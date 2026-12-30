import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";

const { args, error, success } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "flags.filterOptions",
});

/** The options of a `filter` whose label fits a text, for a filter with more options than the page of the list has. */
export class FindOptions extends Query.Service<FindOptions>()(
  "flags/FindOptions",
  {
    args,
    error,
    success,
    staleTime: "1 minute",
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) => (question) =>
        UiRpc.wrap(client["flags.filterOptions"](question))
    )
  );
}
