import { RevisionConflict } from "@louver/contracts/flag/config";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import type { SegmentRevisionSchema } from "@louver/contracts/segment/config";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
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
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { jonas, kiosk, lena, production } from "#test/setup/kiosk.ts";

import type { HandlersOf } from "./calls.ts";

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
  /** Flags that started to use the first segment a moment ago, so only the server knows of them. */
  readonly newUses?: (typeof SegmentOverviewSchema.Type)["uses"];
  /** The flags that use the first segment, for a test that changes them. Only a new live connection notices the change. */
  readonly usesNow?: Ref.Ref<(typeof SegmentOverviewSchema.Type)["uses"]>;
  /** The flags that use the first segment. */
  readonly segmentUses?: (typeof SegmentOverviewSchema.Type)["uses"];
  /** Whether the project starts without the first segment. */
  readonly withoutSegments?: boolean;
}

interface Known {
  readonly details: typeof ProjectSegmentSchema.Type;
  readonly revisions: readonly (typeof SegmentRevisionSchema.Type)[];
  readonly uses: (typeof SegmentOverviewSchema.Type)["uses"];
}

const keysIn = (lists: Segment["included"]) =>
  Num.sumAll(Arr.map(lists, ({ keys }) => keys.length));

const overviewOf = ({ details, revisions, uses }: Known) => ({
  ...details,
  environments: Option.match(Arr.last(revisions), {
    onNone: () => [],
    onSome: ({ actorId, config, createdAt, revision }) => [
      {
        revision,
        environmentId: production.id,
        excluded: keysIn(config.excluded),
        included: keysIn(config.included),
        lastChange: { actorId, createdAt },
        rules: config.rules.length,
      },
    ],
  }),
  uses,
});

/** The segments of Kiosk. Only production keeps what somebody saves, every other environment is empty. `changes` has all segments at the start and after every change, and `first` who is in the first one in production. */
export const startSegments = Effect.fnUntraced(function* ({
  isForAdmins = false,
  segmentKeys = ["ben"],
  segmentRival,
  newUses = [],
  segmentUses = [],
  usesNow = Ref.makeUnsafe(segmentUses),
  withoutSegments = false,
}: SegmentsStart) {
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
    uses: segmentUses,
  };

  const segments = yield* SubscriptionRef.make<readonly Known[]>(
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

  const change = (next: Known) =>
    SubscriptionRef.update(
      segments,
      Arr.map((segment) =>
        segment.details.id === next.details.id ? next : segment
      )
    );

  const save = Effect.fnUntraced(function* (
    actorId: string,
    segment: Known,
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
      Stream.mapEffect((all) =>
        usesNow.pipe(
          Ref.get,
          Effect.map((uses) =>
            Arr.map(all, (segment) =>
              overviewOf(
                segment.details.id === beta.id ? { ...segment, uses } : segment
              )
            )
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

        yield* SubscriptionRef.set(
          segments,
          Arr.append(all, { details: created, revisions: [], uses: [] })
        );

        return created;
      }),
      "segments.delete": Effect.fnUntraced(function* ({ segmentId }) {
        const segment = yield* known(segmentId);
        const uses = [...segment.uses, ...newUses];

        if (Arr.isReadonlyArrayNonEmpty(uses)) {
          return yield* new SegmentInUse({ uses });
        }

        if (isForAdmins) {
          return yield* new Forbidden({ needs: "admin" });
        }

        return yield* SubscriptionRef.update(
          segments,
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
      "segments.list": () =>
        Effect.map(
          SubscriptionRef.get(segments),
          Arr.map(({ details }) => details)
        ),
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
    } satisfies HandlersOf<"segments">,
  };
});
