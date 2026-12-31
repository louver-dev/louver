import {
  SegmentUsesSchema,
  UsesQuestionSchema,
} from "@louver/contracts/flag/list/segment-uses";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { askAgain } from "#dashboard/api/ask-again.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { everyVersion } from "#dashboard/projects/components/kept-current.ts";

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

/** The flags that use a segment, as many in each environment as the question has `rows`. No flag uses a segment that somebody has deleted. `UsesAnswer` says when to load it again. Where a person decides something by the answer, it also loads each time that a component starts to ask. */
export class FindUses extends Query.Service<FindUses>()("segments/FindUses", {
  error,
  args: UsesQuestionSchema.fields,
  staleTime: (_, { environmentId, onlyOn }) =>
    environmentId === undefined || onlyOn ? 0 : "1 minute",
  success: SegmentUsesSchema,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) => (question) =>
        askAgain(FindUses.peek(question), (known) =>
          UiRpc.wrap(
            client["segments.uses"]({ ...question, ...known }).pipe(
              Effect.catchTag("SegmentNotFound", () => Effect.succeed(noUses))
            )
          )
        )
    )
  );
}
