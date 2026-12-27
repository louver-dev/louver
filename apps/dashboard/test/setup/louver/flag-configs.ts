import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
  FlagRevisionSchema,
  RevisionConflict,
} from "@louver/contracts/flag/config";
import { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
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

import { jonas, lena, production } from "../kiosk.ts";
import { flagOf, serves } from "../overview.ts";
import { listCalls, listHandlers, liveRoute } from "./flags.ts";
import type { Flags, ListStart } from "./flags.ts";
import { segmentCalls } from "./segment-calls.ts";
import { startSegments } from "./segments.ts";
import type { SegmentsStart } from "./segments.ts";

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
  })
).merge(listCalls, segmentCalls);

/** The configuration of a flag of `flagOf` that nobody has configured. */
export const untouched = {
  fallthrough: { type: "variant", variant: "on" },
  offVariant: "off",
  on: false,
  rules: [],
  targets: [],
} satisfies FlagConfig;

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

export interface FlagsStart extends ListStart, SegmentsStart {
  readonly flags?: Flags;
  /** What Jonas saves for the first flag in production a moment before the user saves for the first time. */
  readonly rival?: FlagConfig;
  /** What is saved for the first flag in production, the oldest first. Every other flag is untouched. */
  readonly revisions?: readonly (typeof FlagRevisionSchema.Type)[];
}

/** The flags and the segments of Kiosk with their configurations. */
export const startFlags = Effect.fnUntraced(function* (start: FlagsStart) {
  const flags = yield* SubscriptionRef.make(start.flags ?? []);
  const revisions = yield* Ref.make(start.revisions ?? []);
  const rival = yield* Ref.make(Option.fromUndefinedOr(start.rival));
  const segments = yield* startSegments(start);

  const revisionNow = Effect.gen(function* () {
    const saved = yield* Ref.get(revisions);

    return Option.match(Arr.last(saved), {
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
    const saved = yield* Ref.get(revisions);

    return Option.filter(Arr.last(saved), () => isFirst(ref)).pipe(
      Option.getOrElse(() => ({ config: untouched, revision: 0 }))
    );
  });

  const handlers = flagCalls.toLayer({
    ...listHandlers(flags, start),
    ...segments.handlers,
    "flags.evaluate": Effect.fnUntraced(function* ({ context, ...ref }) {
      const { config } = yield* configOf(ref);
      const { variants } = flagOf(1);

      const served = evaluate(
        {
          flags: {
            asked: { ...config, clientSide: false, salt: "salt", variants },
          },
          segments: { beta: yield* segments.first },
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
  });

  return { handlers, live: liveRoute(flags, segments.changes) };
});
