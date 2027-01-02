import { ListQuestionSchema } from "@louver/contracts/list/question";
import { SegmentPageSchema } from "@louver/contracts/segment/list/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { pagedQuery } from "#dashboard/projects/queries/paged/answer.ts";

const { definition, fetcher } = pagedQuery({
  answer: SegmentPageSchema,
  client: LouverClient,
  group: ManagementRpcs,
  question: ListQuestionSchema,
  tag: "segments.page",
});

/** The first `rows` of a list of segments. `KeptCurrent` says when to load it again. */
export class ListSegments extends Query.Service<ListSegments>()(
  "segments/ListSegments",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    fetcher(this)
  );
}

/** The first rows of a list of segments, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownSegmentsSchema = definition.success;
