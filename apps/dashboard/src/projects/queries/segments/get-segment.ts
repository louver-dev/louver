import {
  FoundSegmentSchema,
  NoSegmentSchema,
} from "@louver/contracts/segment/by-key";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { askWithKnown } from "#dashboard/api/ask-again.ts";
import type { LouverClient } from "#dashboard/api/services/louver-client.ts";

const { args, error } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "segments.byKey",
});

const isSegment = Schema.is(FoundSegmentSchema);

/**
 * The segment with a key, in every environment, or that no segment has the key. It tells the server
 * what it has already, so an answer without a change is small. `KeptCurrent` says when to load it again.
 */
export class GetSegment extends Query.Service<GetSegment>()(
  "segments/GetSegment",
  {
    error,
    args: Struct.pick(args.fields, ["key", "projectId"]),
    staleTime: ({ value }) => (isSegment(value) ? "1 minute" : 0),
    success: Schema.Union([FoundSegmentSchema, NoSegmentSchema]),
  }
) {
  static readonly layer = this.toLayer<never, LouverClient, Query.Cache>(
    askWithKnown(
      (question) => GetSegment.peek(question),
      (client, request) => client["segments.byKey"](request)
    )
  );
}
