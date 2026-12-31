import {
  SegmentUsesSchema,
  UsesQuestionSchema,
} from "@louver/contracts/flag/list/segment-uses";
import { SamePageSchema } from "@louver/contracts/list/answer";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { askWithKnown } from "#dashboard/api/ask-again.ts";
import { everyVersion } from "#dashboard/api/known-items.ts";
import type { LouverClient } from "#dashboard/api/services/louver-client.ts";

const { error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "segments.uses",
});

/** How many flags of an environment stand in a question or a review. The page of the segment can show all of them. */
export const rowsInDialog = 10;

const noUses = SegmentUsesSchema.make({
  digest: "",
  places: [],
  version: everyVersion,
});

const isSame = Schema.is(SamePageSchema);

/** The flags that use a segment, as many in each environment as the question has `rows`. No flag uses a segment that somebody has deleted. `UsesAnswer` says when to load it again. Where a person decides something by the answer, it also loads each time that a component starts to ask. */
export class FindUses extends Query.Service<FindUses>()("segments/FindUses", {
  error,
  args: UsesQuestionSchema.fields,
  staleTime: (_, { environmentId, onlyOn }) =>
    environmentId === undefined || onlyOn ? 0 : "1 minute",
  success: Schema.Struct({
    ...Struct.omit(SegmentUsesSchema.fields, ["_tag"]),
    /** What the question searched for. It is empty without a search. */
    query: Schema.String,
  }),
}) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askWithKnown(
      (question) => FindUses.peek(question),
      (client, request) =>
        client["segments.uses"](request).pipe(
          Effect.catchTag("SegmentNotFound", () => Effect.succeed(noUses)),
          Effect.map((answer) =>
            isSame(answer)
              ? answer
              : Struct.assign(answer, { query: request.query ?? "" })
          )
        )
    )
  );
}
