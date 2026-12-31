import type {
  FlagDetailsSchema,
  FlagRefSchema,
  ProjectFlagSchema,
} from "@louver/contracts/flag/flag";
import { EntityKeySchema } from "@louver/contracts/key";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import { Actor } from "@louver/server/actor";
import { UserNames } from "@louver/server/audit";
import { AuditLog } from "@louver/server/audit-log";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Members } from "@louver/server/members";
import { Projects } from "@louver/server/projects";
import { Rulesets } from "@louver/server/rulesets";
import { SdkKeys } from "@louver/server/sdk-keys";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";

export const Services = Layer.mergeAll(
  AuditLog.layer,
  Environments.layer,
  Flags.layer,
  Members.layer,
  Projects.layer,
  Rulesets.layer,
  SdkKeys.layer,
  Segments.layer
);

export const newId = Effect.sync(() => SecureRandom.uuidV7Unsafe());

export const newUser = Effect.map(newId, (id) => UserIdSchema.make(id));

const oneName = (name: Ref.Ref<string>) =>
  Layer.succeed(UserNames, (ids) =>
    name.pipe(
      Ref.get,
      Effect.map((current) => new Map(Arr.map(ids, (id) => [id, current])))
    )
  );

/** Says who changed the rows of a page of these `lists`, first while everybody is called "Lena", and then "Lena Hofmann". `ask` reads the page, and gets the digest of the last one. */
export const namesOnPage = <Lists, E, R, E2, R2>(
  lists: Layer.Layer<Lists, E, R>,
  ask: (known: { readonly known?: string }) => Effect.Effect<
    {
      readonly digest: string;
      readonly rows: readonly {
        readonly changedBy: Option.Option<string>;
      }[];
    },
    E2,
    R2
  >
) =>
  Effect.gen(function* () {
    const name = yield* Ref.make("Lena");

    return yield* Effect.gen(function* () {
      const first = yield* ask({});

      yield* Ref.set(name, "Lena Hofmann");

      const second = yield* ask({ known: first.digest });

      return Arr.map([first, second], ({ rows }) =>
        Arr.map(rows, Struct.get("changedBy"))
      );
    }).pipe(
      Effect.provide(lists.pipe(Layer.provide(oneName(name))), { local: true })
    );
  });

export const named = (key: string) => ({
  key: EntityKeySchema.make(key),
  name: NameSchema.make(`Name of ${key}`),
});

export const outcomeOf = <A, E extends { readonly _tag: string }, R>(
  effect: Effect.Effect<A, E, R>
) =>
  Effect.match(effect, {
    onFailure: ({ _tag }) => _tag,
    onSuccess: () => "Success",
  });

export const isDefect = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.matchCause(effect, {
    onFailure: Cause.hasDies,
    onSuccess: () => false,
  });

export const createProject = Effect.gen(function* () {
  const projects = yield* Projects;

  const key = yield* newId;

  return yield* projects.create(named(key));
});

export const checkout = {
  ...named("checkout"),
  clientSide: false,
  description: DescriptionSchema.make("The new checkout"),
  maintainerId: null,
  tags: ["checkout"],
  variants: [
    { id: "on", value: true },
    { id: "beta", value: { color: "red" } },
    { id: "off", value: null },
  ],
  defaultVariants: { off: "off", on: "on" },
} satisfies Omit<
  typeof ProjectFlagSchema.Type,
  "createdAt" | "id" | "projectId" | "revision"
>;

export const details = Struct.omit(checkout, ["key"]);

export const editFlag = Effect.fnUntraced(function* (
  ref: typeof FlagRefSchema.Type,
  changes: Partial<typeof FlagDetailsSchema.Type>
) {
  const flags = yield* Flags;
  const { revision, ...flag } = yield* flags.get(ref);

  return yield* flags.update({
    ...Struct.pick(flag, Struct.keys(details)),
    ...changes,
    ...ref,
    expectedRevision: revision,
  });
});

export const serving = (variant: string) =>
  ({
    fallthrough: { type: "variant", variant },
    offVariant: "off",
    on: true,
    rules: [],
    targets: [],
  }) satisfies FlagConfig;

/** Saves the first configuration of a flag in an environment, which serves the variant to everybody. */
export const serveFirst = Effect.fnUntraced(function* (
  ref: Effect.Success<typeof createShop>["inProduction"],
  variant: string
) {
  const flags = yield* Flags;

  return yield* flags.saveConfig({
    ...ref,
    config: serving(variant),
    expectedRevision: 0,
  });
});

/** Saves one revision in the `other` environment. Then it saves 22 in `place`: the oldest without an actor, the others as "ann". */
export const saveTwoPages = Effect.fnUntraced(function* <Place, A, E, R>(
  { other, place }: { readonly other: Place; readonly place: Place },
  save: (place: Place, expectedRevision: number) => Effect.Effect<A, E, R>
) {
  yield* save(other, 0);

  yield* save(place, 0);

  yield* Effect.forEach(
    Arr.range(1, 21),
    (expectedRevision) => save(place, expectedRevision),
    { concurrency: 1 }
  ).pipe(Effect.provideService(Actor, "ann"));
});

/** Serves the variant "beta" to everybody in the segment. */
export const servingSegment = (segment: string) =>
  ({
    ...serving("on"),
    rules: [
      {
        conditions: [{ segment, negate: false, type: "segment" }],
        id: "members",
        serve: { type: "variant", variant: "beta" },
      },
    ],
  }) satisfies FlagConfig;

export const testers = {
  ...named("testers"),
  description: DescriptionSchema.make("They try new features"),
};

export const withMembers = (...keys: readonly string[]) =>
  ({
    excluded: [],
    included: [{ keys, kind: "user" }],
    rules: [],
  }) satisfies Segment;

export const createShop = Effect.gen(function* () {
  const environments = yield* Environments;
  const flags = yield* Flags;
  const { id: projectId, key: projectKey } = yield* createProject;

  const production = yield* environments.create({
    ...named("production"),
    projectId,
  });

  const staging = yield* environments.create({
    ...named("staging"),
    projectId,
  });

  const flag = yield* flags.create({ ...checkout, projectId });

  return {
    inProduction: {
      environmentId: production.id,
      flagId: flag.id,
      projectId,
    },
    inStaging: { environmentId: staging.id, flagId: flag.id, projectId },
    flag,
    projectId,
    projectKey,
  };
});

/** A shop with the segment "testers", which has no members yet. */
export const createTesters = Effect.gen(function* () {
  const segments = yield* Segments;
  const shop = yield* createShop;
  const { inProduction, inStaging, projectId } = shop;
  const segment = yield* segments.create({ ...testers, projectId });
  const ref = { projectId, segmentId: segment.id };

  return {
    ...shop,
    segment,
    segmentInProduction: { ...ref, environmentId: inProduction.environmentId },
    segmentInStaging: { ...ref, environmentId: inStaging.environmentId },
  };
});
