import { RevisionConflict } from "@louver/contracts/flag/config";
import { KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import type { SegmentIdSchema } from "@louver/contracts/segment/id";
import {
  SegmentInUse,
  SegmentNotFound,
} from "@louver/contracts/segment/segment";
import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import type { Segment } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { jonas, kiosk, lena, production } from "#test/setup/kiosk.ts";
import type { HandlersOf } from "#test/setup/louver/calls.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import type { Flags, KnownSegment } from "#test/setup/louver/live-server.ts";

import { beta, segmentOf } from "./known.ts";
import { segmentReads } from "./reads.ts";

const pageSize = 20;

const betaTesters = {
  excluded: [],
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

const empty = {
  config: { excluded: [], included: [], rules: [] },
  revision: 0,
};

export interface SegmentsStart {
  /** Whether only admins can change production. The server takes nobody for an admin. */
  readonly isForAdmins?: boolean;
  /** The keys of the people that are always in the first segment, at the start. */
  readonly segmentKeys?: readonly string[];
  /** What Jonas saves for the first segment in production a moment before the user saves for the first time. */
  readonly segmentRival?: Segment;
  /** The flags that start to use the first segment a moment before the user deletes it. */
  readonly newUses?: Uses;
  /** The flags that use the first segment, for a test that changes them. The page notices it with the next change of a flag. */
  readonly usesNow?: Ref.Ref<Uses>;
  /** The flags that use the first segment. */
  readonly segmentUses?: Uses;
  /** What the project has at the start besides the first segment. Nobody has configured these. */
  readonly moreSegments?: readonly (typeof ProjectSegmentSchema.Type)[];
  /** How long an open page waits until it hears of a change of a segment. */
  readonly newsDelay?: Duration.Input;
  /** Whether the project starts without the first segment. */
  readonly withoutSegments?: boolean;
}

/** The segments of Kiosk. Only production keeps what somebody saves, every other environment is empty. `changes` has all segments at the start and after every change of the project, and `first` who is in the first one in production. */
export const startSegments = Effect.fnUntraced(function* (
  {
    isForAdmins = false,
    moreSegments = [],
    newsDelay,
    segmentKeys = ["ben"],
    segmentRival,
    newUses = [],
    segmentUses = [],
    usesNow = Ref.makeUnsafe(segmentUses),
    withoutSegments = false,
  }: SegmentsStart,
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  around: Pick<Parameters<typeof segmentReads>[0], "environments" | "names">
) {
  const rival = yield* Ref.make(Option.fromUndefinedOr(segmentRival));

  const first = {
    details: beta,
    revisions: [
      {
        actorId: jonas.id,
        config: {
          ...betaTesters,
          included: [{ keys: segmentKeys, kind: "user" }],
        },
        createdAt: kiosk.createdAt,
        revision: 1,
      },
    ],
  };

  const segments = yield* SubscriptionRef.make<readonly KnownSegment[]>([
    ...(withoutSegments ? [] : [first]),
    ...Arr.map(moreSegments, (details) => ({ details, revisions: [] })),
  ]);

  const known = Effect.fnUntraced(function* (
    segmentId: typeof SegmentIdSchema.Type
  ) {
    const all = yield* SubscriptionRef.get(segments);

    return yield* Arr.findFirst(
      all,
      ({ details }) => details.id === segmentId
    ).pipe(
      Effect.fromOption,
      Effect.mapError(() => new SegmentNotFound({ segmentId }))
    );
  });

  const reads = segmentReads({ ...around, flags, known, segments, usesNow });

  const write = (changeAll: (all: readonly KnownSegment[]) => KnownSegment[]) =>
    SubscriptionRef.update(segments, changeAll).pipe(
      Effect.andThen(SubscriptionRef.update(flags, (all) => [...all]))
    );

  const change = (next: KnownSegment) =>
    write(
      Arr.map((segment) =>
        segment.details.id === next.details.id ? next : segment
      )
    );

  const save = Effect.fnUntraced(function* (
    actorId: string,
    segment: KnownSegment,
    config: Segment
  ) {
    const saved = {
      actorId,
      config,
      createdAt: yield* DateTime.nowAsDate,
      revision: segment.revisions.length + 1,
    };

    const next = {
      ...segment,
      revisions: Arr.append(segment.revisions, saved),
    };

    yield* change(next);

    return { next, saved };
  });

  return {
    changes:
      newsDelay === undefined
        ? reads.changes
        : reads.changes.pipe(
            Stream.zipWithIndex,
            Stream.mapEffect(([all, index]) =>
              Effect.delay(Effect.succeed(all), index === 0 ? 0 : newsDelay)
            )
          ),
    first: known(beta.id).pipe(
      Effect.map(({ revisions }) =>
        Arr.last(revisions).pipe(
          Option.map(({ config }) => config),
          Option.getOrElse(() => empty.config)
        )
      ),
      Effect.orDie
    ),
    details: SubscriptionRef.get(segments).pipe(
      Effect.map(Arr.map(({ details }) => details))
    ),
    handlers: {
      "segments.create": Effect.fnUntraced(function* ({
        projectId: _projectId,
        ...details
      }) {
        const all = yield* SubscriptionRef.get(segments);

        if (Arr.some(all, (other) => other.details.key === details.key)) {
          return yield* new KeyTaken();
        }

        const created = segmentOf(all.length + 2, details);

        yield* write(Arr.append({ details: created, revisions: [] }));

        return created;
      }),
      "segments.delete": Effect.fnUntraced(function* ({ segmentId }) {
        yield* known(segmentId);

        const uses = yield* Ref.updateAndGet(usesNow, (before) => [
          ...before,
          ...newUses,
        ]);

        if (segmentId === beta.id && Arr.isReadonlyArrayNonEmpty(uses)) {
          return yield* new SegmentInUse({ uses, total: uses.length });
        }

        if (isForAdmins) {
          return yield* new Forbidden({ needs: "admin" });
        }

        return yield* write(
          Arr.filter(({ details }) => details.id !== segmentId)
        );
      }),
      "segments.getConfig": Effect.fnUntraced(function* ({
        environmentId,
        segmentId,
      }) {
        const { revisions } = yield* known(segmentId);

        return Arr.last(revisions).pipe(
          Option.filter(() => environmentId === production.id),
          Option.getOrElse(() => empty)
        );
      }),
      "segments.history": Effect.fnUntraced(function* ({
        before = Infinity,
        segmentId,
      }) {
        const { revisions } = yield* known(segmentId);

        return Fn.pipe(
          Arr.filter(revisions, ({ revision }) => revision < before),
          Arr.reverse,
          Arr.take(pageSize)
        );
      }),
      "segments.saveConfig": Effect.fnUntraced(function* ({
        config,
        expectedRevision,
        segmentId,
      }) {
        const before = yield* known(segmentId);
        const faster = yield* Ref.getAndSet(rival, Option.none());

        const current = Option.isSome(faster)
          ? (yield* save(jonas.id, before, faster.value)).next
          : before;

        const currentRevision = current.revisions.length;

        if (currentRevision !== expectedRevision) {
          return yield* new RevisionConflict({ currentRevision });
        }

        return (yield* save(lena.id, current, config)).saved;
      }),
      "segments.update": Effect.fnUntraced(function* ({
        expectedRevision,
        projectId: _projectId,
        segmentId,
        ...details
      }) {
        const segment = yield* known(segmentId);
        const { revision: currentRevision } = segment.details;

        if (currentRevision !== expectedRevision) {
          return yield* new RevisionConflict({ currentRevision });
        }

        const next = {
          ...segment.details,
          ...details,
          revision: currentRevision + 1,
        };

        yield* change({ ...segment, details: next });

        return next;
      }),
      ...reads.handlers,
    } satisfies HandlersOf<"segments">,
  };
});
