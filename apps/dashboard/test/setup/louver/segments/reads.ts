import type { ExistingSegmentsSchema } from "@louver/contracts/flag/list/existing";
import type { ProjectId } from "@louver/contracts/id";
import { SamePageSchema } from "@louver/contracts/list/answer";
import type { KnownItems } from "@louver/contracts/list/known";
import {
  FoundSegmentSchema,
  NoSegmentSchema,
} from "@louver/contracts/segment/by-key";
import type { SegmentIdSchema } from "@louver/contracts/segment/id";
import { SegmentPageSchema } from "@louver/contracts/segment/list/answer";
import { segmentPageOf } from "@louver/contracts/segment/list/page";
import { ruleSegmentsOf } from "@louver/contracts/segment/rule-segments";
import type { SegmentNotFound } from "@louver/contracts/segment/segment";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as SubscriptionRef from "effect/SubscriptionRef";

import type { HandlersOf } from "#test/setup/louver/calls.ts";
import { usesAnswer } from "#test/setup/louver/flags.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import {
  listedOf,
  mentionedIn,
  versionOf,
} from "#test/setup/louver/live-server.ts";
import type { Flags, KnownSegment } from "#test/setup/louver/live-server.ts";

import { beta } from "./known.ts";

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

/** What the server says about the lists of segments. `usesNow` has the flags that use the first one, and `changes` has all segments at the start and after every change of the project. */
export const segmentReads = ({
  environments,
  flags,
  known,
  names,
  segments,
  usesNow,
}: {
  readonly environments: Effect.Effect<
    Parameters<typeof usesAnswer>[0]["environments"]
  >;
  readonly flags: SubscriptionRef.SubscriptionRef<Flags>;
  readonly known: (
    segmentId: typeof SegmentIdSchema.Type
  ) => Effect.Effect<KnownSegment, SegmentNotFound>;
  readonly names: Effect.Effect<KnownItems<unknown>["names"]>;
  readonly segments: SubscriptionRef.SubscriptionRef<readonly KnownSegment[]>;
  readonly usesNow: Ref.Ref<Uses>;
}) => {
  const overviewsIn = Effect.fnUntraced(function* (projectId: ProjectId) {
    const all = yield* SubscriptionRef.get(segments);
    const places = yield* environments;
    const uses = yield* Ref.get(usesNow);

    return Arr.flatMap(all, (segment) => {
      const own = usesOf(segment, uses);

      return segment.details.projectId === projectId
        ? [{ ...listedOf(segment, places, own), uses: own }]
        : [];
    });
  });

  const pageFor = Effect.fnUntraced(function* (
    question: Parameters<typeof segmentPageOf>[1]
  ) {
    const flagsNow = yield* SubscriptionRef.get(flags);

    const page = segmentPageOf(
      { items: yield* overviewsIn(question.projectId), names: yield* names },
      question
    );

    return {
      ...page,
      digest: String(Hash.hash(page)),
      version: versionOf(flagsNow),
    };
  });

  return {
    handlers: {
      "segments.byKey": Effect.fnUntraced(function* ({
        key,
        known: before,
        projectId,
      }) {
        const all = yield* SubscriptionRef.get(segments);
        const places = yield* environments;
        const uses = yield* Ref.get(usesNow);
        const flagsNow = yield* SubscriptionRef.get(flags);
        const version = versionOf(flagsNow);
        const everybody = yield* names;

        return Arr.findFirst(
          all,
          ({ details }) =>
            details.key === key && details.projectId === projectId
        ).pipe(
          Option.match({
            onNone: () => NoSegmentSchema.make({ version }),
            onSome: (found) => {
              const segment = listedOf(found, places, usesOf(found, uses));

              const people = mentionedIn(everybody, segment);

              const digest = String(Hash.hash({ people, segment }));

              return digest === before
                ? SamePageSchema.make({ version })
                : FoundSegmentSchema.make({ digest, people, segment, version });
            },
          })
        );
      }),
      "segments.byKeys": Effect.fnUntraced(function* (question) {
        const items = yield* overviewsIn(question.projectId);
        const flagsNow = yield* SubscriptionRef.get(flags);

        return {
          ...ruleSegmentsOf(items, question),
          version: versionOf(flagsNow),
        };
      }),
      "segments.existing": ({ places }) =>
        Effect.zipWith(
          SubscriptionRef.get(segments),
          environments,
          existingIn(places)
        ),
      "segments.page": ({ known: before, ...question }) =>
        Effect.map(pageFor(question), (page) =>
          page.digest === before
            ? SamePageSchema.make(page)
            : SegmentPageSchema.make(page)
        ),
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
    } satisfies Partial<HandlersOf<"segments">>,
  };
};
