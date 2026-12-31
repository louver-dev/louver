import { RevisionConflict } from "@louver/contracts/flag/config";
import type { ExistingSegmentsSchema } from "@louver/contracts/flag/list/existing";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import {
  ProjectSegmentSchema,
  SegmentInUse,
  SegmentNotFound,
} from "@louver/contracts/segment/segment";
import type { SegmentDetailsSchema } from "@louver/contracts/segment/segment";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import type { Segment } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { jonas, kiosk, lena, production } from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";
import { usesAnswer } from "./flags.ts";
import type { Uses } from "./flags.ts";
import { listedOf } from "./live-server.ts";
import type { Flags, KnownSegment } from "./live-server.ts";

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

const segmentOf = (
  number: number,
  details: Pick<typeof ProjectSegmentSchema.Type, "key"> &
    typeof SegmentDetailsSchema.Type
) =>
  ProjectSegmentSchema.make({
    ...details,
    id: SegmentIdSchema.make(`019c0000-0000-7000-8000-00000000030${number}`),
    projectId: kiosk.id,
    createdAt: kiosk.createdAt,
    revision: 1,
  });

/** The first segment, which everybody has at the start. */
export const beta = segmentOf(1, {
  description: DescriptionSchema.make(""),
  key: EntityKeySchema.make("beta"),
  name: NameSchema.make("Beta testers"),
});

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
  /** Whether the project starts without the first segment. */
  readonly withoutSegments?: boolean;
}

const usesOf = ({ details }: KnownSegment, uses: Uses) =>
  details.id === beta.id ? uses : [];

const existingIn =
  (places: (typeof ExistingSegmentsSchema.Type)["places"]) =>
  (
    segments: readonly KnownSegment[],
    environments: Parameters<typeof usesAnswer>[0]["environments"]
  ) =>
    Arr.filter(
      places,
      ({ environmentId, segmentId }) =>
        Arr.some(segments, ({ details }) => details.id === segmentId) &&
        Arr.some(environments, ({ id }) => id === environmentId)
    );

/** The segments of Kiosk. Only production keeps what somebody saves, every other environment is empty. `changes` has all segments at the start and after every change of the project, and `first` who is in the first one in production. */
export const startSegments = Effect.fnUntraced(function* (
  {
    isForAdmins = false,
    segmentKeys = ["ben"],
    segmentRival,
    newUses = [],
    segmentUses = [],
    usesNow = Ref.makeUnsafe(segmentUses),
    withoutSegments = false,
  }: SegmentsStart,
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  environments: Effect.Effect<Parameters<typeof usesAnswer>[0]["environments"]>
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

  const segments = yield* SubscriptionRef.make<readonly KnownSegment[]>(
    withoutSegments ? [] : [first]
  );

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
    changes: SubscriptionRef.changes(segments).pipe(
      Stream.zipLatest(SubscriptionRef.changes(flags)),
      Stream.mapEffect(([all]) =>
        Effect.zipWith(environments, Ref.get(usesNow), (places, uses) =>
          Arr.map(all, (segment) =>
            listedOf(segment, places, usesOf(segment, uses))
          )
        )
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
      "segments.existing": ({ places }) =>
        Effect.zipWith(
          SubscriptionRef.get(segments),
          environments,
          existingIn(places)
        ),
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
      "segments.uses": Effect.fnUntraced(function* (question) {
        const segment = yield* known(question.segmentId);
        const all = yield* SubscriptionRef.get(flags);
        const uses = yield* Ref.get(usesNow);

        const used = {
          environments: yield* environments,
          uses: usesOf(segment, uses),
        };

        return usesAnswer(used, all, question);
      }),
    } satisfies HandlersOf<"segments">,
  };
});
