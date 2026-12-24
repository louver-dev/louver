import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { FlagDefinition } from "@louver/core/definition";
import type { FlagConfig, Variant } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import type { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

/** Who gets the value `true`. Without options, everyone gets it. */
export interface TurnOnOptions {
  /** The part of the users who get `true`, from 0 to 100. A user keeps the same value when you raise it. Defaults to 100. */
  readonly percent?: number;
  /** The keys of users who always get `true`. */
  readonly users?: readonly string[];
  /** Set it to `true` if browsers read the flag. If you leave it out, a new flag stays on the server and an existing flag does not change. */
  readonly clientSide?: boolean;
}

/** The flag has no variant with this value, so it is not a boolean flag in Louver. */
export class NotBoolean extends Schema.TaggedError<
  NotBoolean,
  { readonly brand: unique symbol }
>()("NotBoolean", { key: Schema.String }) {
  /** @returns The text that appears in the log. */
  override get message() {
    return `The flag ${this.key} does not have the variants true and false`;
  }
}

const decodeKey = Schema.decodeEffect(EntityKeySchema);

const decodeOptions = Schema.decodeEffect(
  Schema.Struct({
    percent: Schema.Finite.check(
      Schema.isBetween({ maximum: 100, minimum: 0 })
    ),
    users: Schema.Array(Schema.NonEmptyString),
  })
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
 * @returns One function for each direction.
 */
export const switchesIn = (
  flags: Flags["Service"],
  environment: Effect.Effect<typeof EnvironmentRefSchema.Type>
) => {
  const findOrCreate = Effect.fnUntraced(function* (
    projectId: ProjectId,
    key: EntityKey
  ) {
    const all = yield* flags.list(projectId);

    return yield* Arr.findFirst(all, (flag) => flag.key === key).pipe(
      Option.match({
        onNone: () =>
          flags.create({
            key,
            projectId,
            clientSide: false,
            defaultVariants: { off: "off", on: "on" },
            description: DescriptionSchema.make(""),
            name: NameSchema.make(key),
            variants: [
              { id: "on", value: true },
              { id: "off", value: false },
            ],
          }),
        onSome: Effect.succeed,
      })
    );
  });

  const save = Effect.fnUntraced(
    function* (
      { key }: FlagDefinition<boolean>,
      {
        clientSide,
        change,
      }: {
        readonly change: (
          config: FlagConfig,
          variants: { readonly off: string; readonly on: string }
        ) => FlagConfig;
        readonly clientSide?: boolean | undefined;
      }
    ) {
      const { environmentId, projectId } = yield* environment;
      const flagKey = yield* decodeKey(key);
      const flag = yield* findOrCreate(projectId, flagKey);
      const { id: flagId, revision: flagRevision } = flag;

      if (clientSide !== undefined && clientSide !== flag.clientSide) {
        yield* flags.update({
          ...flag,
          clientSide,
          flagId,
          expectedRevision: flagRevision,
        });
      }

      const ref = { environmentId, flagId, projectId };
      const { config, revision } = yield* flags.getConfig(ref);

      yield* flags.saveConfig({
        ...ref,
        config: change(config, {
          off: yield* variantServing(false, flag),
          on: yield* variantServing(true, flag),
        }),
        expectedRevision: revision,
      });
    },
    Effect.retry({ times: 5, while: isOverwritten }),
    Effect.catchTag(
      [
        "EnvironmentNotFound",
        "FlagNotFound",
        "InvalidConfig",
        "InvalidFlag",
        "KeyTaken",
        "RevisionConflict",
        "VariantInUse",
      ],
      Effect.die
    )
  );

  return {
    turnOff: Effect.fn("turnOff")((flag: FlagDefinition<boolean>) =>
      save(flag, {
        change: (config, { off }) => ({
          ...config,
          offVariant: off,
          on: false,
        }),
      })
    ),
    turnOn: Effect.fn("turnOn")(function* (
      flag: FlagDefinition<boolean>,
      { clientSide, percent = everyone, users = [] }: TurnOnOptions = {}
    ) {
      yield* decodeOptions({ percent, users });

      yield* save(flag, {
        clientSide,
        change: (_, { off, on }) => ({
          fallthrough: share(percent, on, off),
          offVariant: off,
          on: true,
          rules: [],
          targets:
            users.length === 0
              ? []
              : [{ keys: Arr.dedupe(users), kind: "user", variant: on }],
        }),
      });
    }),
  };
};
