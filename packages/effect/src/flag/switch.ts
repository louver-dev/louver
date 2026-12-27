import { nobody } from "@louver/contracts/flag/maintainer";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { EntityKeySchema } from "@louver/contracts/key";
import { nameFromKey } from "@louver/contracts/new-text";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import { DescriptionSchema } from "@louver/contracts/text";
import type { FlagDefinition } from "@louver/core/definition";
import type { FlagConfig, Variant } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import type { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { requireNoForeignRules } from "./foreign-rules.ts";

/** Who gets the value `true`. Without `percent` and `users`, everyone gets it. With only `users`, nobody else gets it. An option that is `undefined` is an error, because a missing setting must not turn a flag on for everyone. */
export interface TurnOnOptions {
  /** The part of the users who get `true`, from 0 to 100. If you raise it, the users in this part keep `true`. 100 also covers a user without a key. Defaults to 100, or to 0 if you set `users`. */
  readonly percent?: number;
  /** Deletes the rules and exceptions that somebody else set for the flag. Defaults to `false`: the call then fails with `RulesWouldBeLost`. */
  readonly replace?: boolean;
  /** The keys of users who always get `true`. An empty list is nobody. */
  readonly users?: readonly string[];
}

/** The flag has no variant with this value, so it is not a boolean flag in Louver. */
export class NotBoolean extends Schema.TaggedError<
  NotBoolean,
  { readonly brand: unique symbol }
>()("NotBoolean", { key: Schema.String }) {
  /**
   * Explains the error.
   *
   * @returns The text that appears in the log.
   */
  override get message() {
    return `The flag ${this.key} does not have the variants true and false`;
  }
}

const decodeKey = Schema.decodeEffect(EntityKeySchema);

const decodeOptions = Schema.decodeEffect(
  Schema.Struct({
    percent: Schema.optionalKey(
      Schema.Finite.check(Schema.isBetween({ maximum: 100, minimum: 0 }))
    ),
    replace: Schema.optionalKey(Schema.Boolean),
    users: Schema.NonEmptyString.pipe(Schema.Array, Schema.optionalKey),
  }),
  { onExcessProperty: "error" }
);

const weightOfOnePercent = 1000;
const everyone = 100;

const share = (percent: number, on: string, off: string) => {
  if (percent === everyone) {
    return { type: "variant", variant: on } satisfies Serve;
  }

  const weight = Math.round(percent * weightOfOnePercent);

  return {
    kind: "user",
    split: [
      { variant: on, weight },
      { variant: off, weight: everyone * weightOfOnePercent - weight },
    ],
    type: "rollout",
  } satisfies Serve;
};

const isOverwritten = Predicate.or(
  Predicate.isTagged("KeyTaken"),
  Predicate.or(
    Predicate.isTagged("FlagNotFound"),
    Predicate.isTagged("RevisionConflict")
  )
);

const defects = [
  "EnvironmentNotFound",
  "FlagNotFound",
  "InvalidConfig",
  "InvalidFlag",
  "KeyTaken",
  "RevisionConflict",
] as const;

const variantServing = (
  value: boolean,
  {
    key,
    variants,
  }: { readonly key: string; readonly variants: readonly Variant[] }
) =>
  Arr.findFirst(variants, (variant) => variant.value === value).pipe(
    Effect.fromOption(() => new NotBoolean({ key })),
    Effect.map(({ id }) => id)
  );

/**
 * Turns boolean flags on and off. If a flag does not exist, it creates the flag first.
 *
 * @param flags - The service that stores the flags.
 * @param environment - Finds the environment to change.
 * @returns One function for each change.
 */
export const switchesIn = (
  flags: Flags["Service"],
  environment: Effect.Effect<typeof EnvironmentRefSchema.Type>
) => {
  const findOrCreate = Effect.fnUntraced(function* (
    projectId: ProjectId,
    key: EntityKey,
    isOnByDefault: boolean
  ) {
    const all = yield* flags.list(projectId);

    return yield* Arr.findFirst(all, (flag) => flag.key === key).pipe(
      Option.match({
        onNone: () =>
          flags.create({
            key,
            projectId,
            clientSide: false,
            defaultVariants: { off: isOnByDefault ? "on" : "off", on: "on" },
            description: DescriptionSchema.make(""),
            maintainerId: nobody,
            name: nameFromKey(key),
            tags: [],
            variants: [
              { id: "on", value: true },
              { id: "off", value: false },
            ],
          }),
        onSome: Effect.succeed,
      })
    );
  });

  const open = Effect.fnUntraced(function* ({
    default: isOnByDefault,
    key,
  }: FlagDefinition<boolean>) {
    const { environmentId, projectId } = yield* environment;
    const flagKey = yield* decodeKey(key);
    const flag = yield* findOrCreate(projectId, flagKey, isOnByDefault);
    const off = yield* variantServing(false, flag);
    const on = yield* variantServing(true, flag);
    const ref = { environmentId, projectId, flagId: flag.id };
    const { config, revision } = yield* flags.getConfig(ref);

    return {
      save: (next: FlagConfig) =>
        flags.saveConfig({ ...ref, config: next, expectedRevision: revision }),
      config,
      off,
      on,
    };
  });

  return {
    allowBrowsers: Effect.fn("allowBrowsers")(
      function* ({ default: isOnByDefault, key }: FlagDefinition<boolean>) {
        const { projectId } = yield* environment;
        const flagKey = yield* decodeKey(key);
        const flag = yield* findOrCreate(projectId, flagKey, isOnByDefault);
        const { id: flagId, revision: expectedRevision } = flag;

        if (flag.clientSide) {
          return;
        }

        yield* flags.update({
          ...flag,
          expectedRevision,
          flagId,
          clientSide: true,
        });
      },
      Effect.retry({ while: isOverwritten }),
      Effect.catchTag(
        [
          "FlagNotFound",
          "InvalidFlag",
          "KeyTaken",
          "RevisionConflict",
          "VariantInUse",
        ],
        Effect.die
      )
    ),
    turnOff: Effect.fn("turnOff")(
      function* (flag: FlagDefinition<boolean>) {
        const { config, off, save } = yield* open(flag);

        yield* save({ ...config, offVariant: off, on: false });
      },
      Effect.retry({ while: isOverwritten }),
      Effect.catchTag(defects, Effect.die)
    ),
    turnOn: Effect.fn("turnOn")(
      function* (flag: FlagDefinition<boolean>, options: TurnOnOptions = {}) {
        const { percent, replace, users } = yield* decodeOptions(options);
        const part = percent ?? (users === undefined ? everyone : 0);
        const keys = Arr.dedupe(users ?? []);
        const { config, off, on, save } = yield* open(flag);

        if (replace !== true) {
          yield* requireNoForeignRules(flag.key, config, on);
        }

        yield* save({
          fallthrough: share(part, on, off),
          offVariant: off,
          on: true,
          rules: [],
          targets:
            keys.length === 0 ? [] : [{ keys, kind: "user", variant: on }],
        });
      },
      Effect.retry({ while: isOverwritten }),
      Effect.catchTag(defects, Effect.die)
    ),
  };
};
