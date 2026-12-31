import { ListQuestionSchema } from "@louver/contracts/list/question";
import { SegmentPageSchema } from "@louver/contracts/segment/list/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  askForRows,
  pagedQuery,
} from "#dashboard/projects/queries/paged-answer.ts";

const { error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "segments.page",
});

const definition = pagedQuery({
  error,
  answer: SegmentPageSchema,
  question: ListQuestionSchema,
});

/** The first rows of a list of segments, the `question` that they answer, and how many rows the page `asked` for. */
export const ShownSegmentsSchema = definition.success;

/** The first `rows` of a list of segments. `KeptCurrent` says when to load it again. */
export class ListSegments extends Query.Service<ListSegments>()(
  "segments/ListSegments",
  definition
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askForRows(
      (asked) => ListSegments.peek(asked),
      (client, request) => client["segments.page"](request)
    )
  );
}
