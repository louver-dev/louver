import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
  FlagRevisionSchema,
  RevisionConflict,
} from "@louver/contracts/flag/config";
import { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
} from "@louver/contracts/segment/config";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import { evaluate } from "@louver/core/evaluate";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { startConfig } from "../../src/flag-config/start-config.ts";
import { listCalls, listHandlers, liveRoute } from "./flags.ts";
import type { Flags, RivalDetails } from "./flags.ts";
import { jonas, kiosk, lena, production } from "./kiosk.ts";
import { flagOf, serves } from "./overview.ts";

const pageSize = 20;

export const flagCalls = RpcGroup.make(
  Rpc.make("flags.evaluate", {
    payload: {
      ...FlagConfigRefSchema.fields,
      context: EvaluationContextSchema,
    },
    success: ServedVariantSchema,
  }),
  Rpc.make("flags.getConfig", {
    payload: FlagConfigRefSchema,
    success: CurrentConfigSchema,
  }),
  Rpc.make("flags.history", {
    payload: {
      ...FlagConfigRefSchema.fields,
      before: Schema.optionalKey(Schema.Natural),
    },
    success: Schema.Array(FlagRevisionSchema),
  }),
  Rpc.make("flags.saveConfig", {
    error: RevisionConflict,
    payload: {
      ...FlagConfigRefSchema.fields,
      config: CurrentConfigSchema.fields.config,
      expectedRevision: Schema.Natural,
    },
    success: CurrentConfigSchema,
  }),
  Rpc.make("segments.getConfig", {
    payload: SegmentConfigRefSchema,
    success: CurrentSegmentConfigSchema,
  }),
  Rpc.make("segments.list", {
    payload: { projectId: ProjectIdSchema },
    success: Schema.Array(ProjectSegmentSchema),
  })
).merge(listCalls);

/** The configuration of a flag of `flagOf` that nobody has configured. */
export const untouched = startConfig({ off: "off", on: "on" });

/** What Jonas saved for the first flag in production, one hour after the other, the oldest first. */
export const savedByJonas = (configs: readonly FlagConfig[]) =>
  Arr.map(configs, (config, index) =>
    FlagRevisionSchema.make({
      config,
      actorId: jonas.id,
      createdAt: DateTime.makeUnsafe("2026-02-01T08:00:00Z").pipe(
        DateTime.add({ hours: index }),
        DateTime.toDateUtc
      ),
      revision: index + 1,
    })
  );

const segments = [
  ProjectSegmentSchema.make({
    id: SegmentIdSchema.make("019c0000-0000-7000-8000-000000000301"),
    projectId: kiosk.id,
    key: EntityKeySchema.make("beta"),
    name: NameSchema.make("Beta testers"),
    description: DescriptionSchema.make(""),
    createdAt: kiosk.createdAt,
  }),
];

const betaTesters = {
  excluded: [],
  included: [{ keys: ["ben"], kind: "user" }],
  rules: [
    {
      conditions: [
        {
          attribute: "plan",
          kind: "organization",
          negate: false,
          test: { operator: "in" as const, values: ["beta"] },
          type: "attribute" as const,
        },
      ],
    },
  ],
};

const servedNow = ({
  actorId,
  config,
  createdAt,
  revision,
}: typeof FlagRevisionSchema.Type) =>
  serves({
    revision,
    fallthrough: config.fallthrough,
    lastChange: { actorId, createdAt },
    offVariant: config.offVariant,
    on: config.on,
    rules: config.rules.length,
    targets: config.targets.length,
  });

const isFirst = ({
  environmentId,
  flagId,
}: Pick<typeof FlagConfigRefSchema.Type, "environmentId" | "flagId">) =>
  flagId === flagOf(1).id && environmentId === production.id;

export interface FlagsStart {
  readonly flags?: Flags;
  /** What Jonas saves for the first flag in production a moment before the user saves for the first time. */
  readonly rival?: FlagConfig;
  readonly rivalDetails?: RivalDetails;
  /** What is saved for the first flag in production, the oldest first. Every other flag is untouched. */
  readonly revisions?: readonly (typeof FlagRevisionSchema.Type)[];
}

/** The flags of Kiosk with their configurations. */
export const startFlags = Effect.fnUntraced(function* (start: FlagsStart) {
  const flags = yield* SubscriptionRef.make(start.flags ?? []);
  const revisions = yield* Ref.make(start.revisions ?? []);
  const rival = yield* Ref.make(Option.fromUndefinedOr(start.rival));

  const revisionNow = Effect.gen(function* () {
    const last = Arr.last(yield* Ref.get(revisions));

    return Option.match(last, {
      onNone: () => 0,
      onSome: ({ revision }) => revision,
    });
  });

  const save = Effect.fnUntraced(function* (
    actorId: string,
    config: FlagConfig
  ) {
    const saved = {
      actorId,
      config,
      createdAt: yield* DateTime.nowAsDate,
      revision: (yield* revisionNow) + 1,
    };

    yield* Ref.update(revisions, Arr.append(saved));

    yield* SubscriptionRef.update(
      flags,
      Arr.map((flag) =>
        flag.id === flagOf(1).id
          ? { ...flag, environments: [servedNow(saved)] }
          : flag
      )
    );

    return saved;
  });

  const configOf = Effect.fnUntraced(function* (
    ref: Parameters<typeof isFirst>[0]
  ) {
    const last = Arr.last(yield* Ref.get(revisions));

    return Option.filter(last, () => isFirst(ref)).pipe(
      Option.getOrElse(() => ({ config: untouched, revision: 0 }))
    );
  });

  const handlers = flagCalls.toLayer({
    ...listHandlers(flags, start.rivalDetails),
    "flags.evaluate": Effect.fnUntraced(function* ({ context, ...ref }) {
      const { config } = yield* configOf(ref);
      const { variants } = flagOf(1);

      const served = evaluate(
        {
          flags: {
            asked: { ...config, clientSide: false, salt: "salt", variants },
          },
          segments: { beta: betaTesters },
          version: 1,
        },
        "asked",
        context
      );

      return served.type === "served"
        ? served
        : yield* Effect.die(served.error);
    }),
    "flags.getConfig": configOf,
    "flags.history": ({ before = Infinity }) =>
      Effect.gen(function* () {
        const all = yield* Ref.get(revisions);

        return Fn.pipe(
          Arr.filter(all, ({ revision }) => revision < before),
          Arr.reverse,
          Arr.take(pageSize)
        );
      }),
    "flags.saveConfig": Effect.fnUntraced(function* ({
      config,
      expectedRevision,
    }) {
      yield* Effect.flatMap(
        Ref.getAndSet(rival, Option.none()),
        Option.match({
          onNone: () => Effect.void,
          onSome: (faster) => Effect.asVoid(save(jonas.id, faster)),
        })
      );

      const currentRevision = yield* revisionNow;

      if (currentRevision !== expectedRevision) {
        return yield* new RevisionConflict({ currentRevision });
      }

      return yield* save(lena.id, config);
    }),
    "segments.getConfig": () =>
      Effect.succeed({ config: betaTesters, revision: 1 }),
    "segments.list": () => Effect.succeed(segments),
  });

  return { handlers, live: liveRoute(flags) };
});
