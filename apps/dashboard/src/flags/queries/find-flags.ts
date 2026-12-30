import {
  FlagHitsSchema,
  HitsQuestionSchema,
} from "@louver/contracts/flag/list/hits";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

const { error } = UiRpc.schemas({ group: ManagementRpcs, tag: "flags.hits" });

/** The flags that a search offers, and the `projectId` and the `query` that they belong to. While another search loads, a component still has the flags of the last one. */
export class FindFlags extends Query.Service<FindFlags>()("flags/FindFlags", {
  error,
  args: HitsQuestionSchema,
  staleTime: "1 minute",
  success: Schema.Struct({
    ...FlagHitsSchema.fields,
    projectId: HitsQuestionSchema.fields.projectId,
    query: HitsQuestionSchema.fields.query,
  }),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) => (question) =>
        UiRpc.wrap(client["flags.hits"](question)).pipe(
          Effect.map(
            Struct.assign(Struct.pick(question, ["projectId", "query"]))
          )
        )
    )
  );
}
