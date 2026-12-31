import type { ExistingSegmentsSchema } from "@louver/contracts/flag/list/existing";
import type { ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { SamePageSchema } from "@louver/contracts/list/answer";
import type { ListQuestionSchema } from "@louver/contracts/list/question";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import {
  FoundSegmentSchema,
  NoSegmentSchema,
} from "@louver/contracts/segment/by-key";
import type {
  SegmentsByKeySchema,
  SegmentsQuestionSchema,
} from "@louver/contracts/segment/by-key";
import { SegmentPageSchema } from "@louver/contracts/segment/list/answer";
import { segmentPageOf } from "@louver/contracts/segment/list/page";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { ruleSegmentsOf } from "@louver/contracts/segment/rule-segments";
import { Database } from "@louver/db/database";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as HashSet from "effect/HashSet";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ProjectRows } from "#server/project/rows.ts";
import { listMemory } from "#server/watch/list-memory.ts";
import { namedItems } from "#server/watch/named-items.ts";
import { itemByKey, visibleItems } from "#server/watch/visible-items.ts";

import {
  SegmentOverviews,
  listedSegment,
  peopleInSegment,
} from "./overviews.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(SegmentPageSchema.fields, ["_tag", "digest", "version"])
);

/** Answers what people want to see of the segments of a project. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class SegmentLists extends Context.Service<
  SegmentLists,
  {
    /** The first `rows` of the list that answers the question. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof ListQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<
      typeof SegmentPageSchema.Type | typeof SamePageSchema.Type,
      ProjectNotFound
    >;
    /** The segment with a key, in every environment and with the names of the people in it, or that the project has none. Pass the digest of the segment that you have as `known`, and you get `Same` if it is still right. */
    readonly byKey: (question: {
      readonly key: EntityKey;
      readonly known?: string;
      readonly projectId: ProjectId;
    }) => Effect.Effect<
      | typeof FoundSegmentSchema.Type
      | typeof NoSegmentSchema.Type
      | typeof SamePageSchema.Type,
      ProjectNotFound
    >;
    /** The segments that have one of these keys, for the rules that ask for them. */
    readonly byKeys: (
      question: typeof SegmentsQuestionSchema.Type
    ) => Effect.Effect<typeof SegmentsByKeySchema.Type, ProjectNotFound>;
    /** Which of these places the project has: the segment and the environment are both there. */
    readonly existing: (
      question: typeof ExistingSegmentsSchema.Type
    ) => Effect.Effect<
      (typeof ExistingSegmentsSchema.Type)["places"],
      ProjectNotFound
    >;
  }
>()("@louver/server/segment/lists/SegmentLists") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { listOfProject } = yield* ProjectRows;
      const { environments, segments } = db.tables;

      const overviews = yield* SegmentOverviews;

      const lists = yield* listMemory({
        latest: yield* namedItems(overviews, peopleInSegment),
        pageOf: segmentPageOf,
        shown: ShownSchema,
      });

      const read = visibleItems(overviews);

      const byKey = yield* itemByKey({
        read,
        found: (segment, about) =>
          FoundSegmentSchema.make({ ...about, segment }),
        idsIn: peopleInSegment,
        none: (about) => NoSegmentSchema.make(about),
        shown: ListedSegmentSchema,
        shownOf: listedSegment,
      });

      return SegmentLists.of({
        byKey: Effect.fn("SegmentLists.byKey")(function* (question) {
          return yield* byKey(question);
        }),
        byKeys: Effect.fn("SegmentLists.byKeys")(function* (question) {
          const { items, version } = yield* read(question.projectId);

          return { ...ruleSegmentsOf(items, question), version };
        }),
        existing: Effect.fn("SegmentLists.existing")(function* ({
          places,
          projectId,
        }) {
          const inProject = yield* listOfProject(
            projectId,
            segments,
            db.select({ id: segments.id }).from(segments)
          );

          const around = yield* listOfProject(
            projectId,
            environments,
            db.select({ id: environments.id }).from(environments)
          );

          const segmentIds = HashSet.fromIterable(
            Arr.map(inProject, ({ id }) => id)
          );

          const environmentIds = HashSet.fromIterable(
            Arr.map(around, ({ id }) => id)
          );

          return Arr.filter(
            places,
            ({ environmentId, segmentId }) =>
              HashSet.has(segmentIds, segmentId) &&
              HashSet.has(environmentIds, environmentId)
          );
        }),
        page: Effect.fn("SegmentLists.page")(function* (question) {
          return yield* lists.page(question);
        }),
      });
    })
  ).pipe(
    Layer.provide([
      Digest.layerWebCrypto,
      ProjectRows.layer,
      SegmentOverviews.layer,
    ])
  );
}
