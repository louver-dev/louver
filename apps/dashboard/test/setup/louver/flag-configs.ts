import type { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import {
  FlagRevisionSchema,
  RevisionConflict,
} from "@louver/contracts/flag/config";
import type { KnownAttributeSchema } from "@louver/contracts/sdk/known-attributes";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { evaluate } from "@louver/core/evaluate";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { jonas, kiosk, lena, production } from "#test/setup/kiosk.ts";
import { startSegments } from "#test/setup/louver/segments/segments.ts";
import type { SegmentsStart } from "#test/setup/louver/segments/segments.ts";

import type { HandlersOf } from "./calls.ts";
import { startContextKeys } from "./context-keys.ts";
import { listHandlers } from "./flags.ts";
import type { ListStart } from "./flags.ts";
import { historyPage, liveRoute, versionOf } from "./live-server.ts";
import type { Flags } from "./live-server.ts";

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
      keyDeletedAt: null,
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

/** What the apps of Kiosk describe. A test can add something while the page is open. */
export const attributesOf = (
  attributes: readonly (typeof KnownAttributeSchema.Type)[]
) => Ref.makeUnsafe(attributes);

export interface FlagsStart extends ListStart, SegmentsStart {
  readonly attributes?: ReturnType<typeof attributesOf>;
  /** What the page "Delete a key" finds in the flags and segments. */
  readonly contextKeys?: Parameters<typeof startContextKeys>[0];
  readonly flags?: Flags;
  /** What Jonas saves for the first flag in production a moment before the user saves for the first time. */
  readonly rival?: FlagConfig;
  /** How many revisions of a flag the server returns at once. A real server returns fewer if they are large. */
  readonly pageSize?: number;
  /** What is saved for the first flag in production, the oldest first. Every other flag is untouched. */
  readonly revisions?: readonly (typeof FlagRevisionSchema.Type)[];
}

/** The flags and the segments of Kiosk with their configurations. `names` has the names of all people, and `environmentsOf` the environments of a project. Run `raiseVersion` after a change of something else in the project. */
export const startFlags = Effect.fnUntraced(function* (
  start: FlagsStart,
  around: Parameters<typeof listHandlers>[1]
) {
  const flags = yield* SubscriptionRef.make(start.flags ?? []);
  const revisions = yield* Ref.make(start.revisions ?? []);
  const rival = yield* Ref.make(Option.fromUndefinedOr(start.rival));

  const attributes = start.attributes ?? attributesOf([]);

  const contextKeys = yield* startContextKeys(start.contextKeys ?? {});

  const segments = yield* startSegments(start, flags, {
    environments: around.environmentsOf(kiosk.id),
    names: around.names,
  });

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
      keyDeletedAt: null,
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

  const handlers = {
    ...listHandlers(flags, around, start),
    ...contextKeys,
    ...segments.handlers,
    "attributes.list": Effect.fnUntraced(function* () {
      const flagsNow = yield* SubscriptionRef.get(flags);

      return {
        attributes: yield* Ref.get(attributes),
        version: versionOf(flagsNow),
      };
    }),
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
        const names = yield* around.names;

        return historyPage(names, all, { before, size: start.pageSize ?? 20 });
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
  } satisfies HandlersOf<"attributes" | "flags" | "segments">;

  return {
    handlers,
    existing: Effect.all(
      { flag: SubscriptionRef.get(flags), segment: segments.details },
      { concurrency: 1 }
    ),
    live: liveRoute(flags, {
      newsDelay: start.newsDelay,
      version: start.answers?.version,
    }),
    raiseVersion: SubscriptionRef.update(flags, (all) => [...all]),
  };
});
