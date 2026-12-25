import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import { ManagementRpcs } from "@louver/rpc/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

const { error, success } = UiRpc.schemas({
  group: ManagementRpcs,
  tag: "flags.history",
});

/**
 * The saved configurations of a flag in an environment, the newest first. Pass the `revision` that
 * `WatchFlags` knows, so that a new one loads by itself.
 */
export class ListRevisions extends Query.InfiniteService<ListRevisions>()(
  "flags/ListRevisions",
  {
    error,
    args: { ...FlagConfigRefSchema.fields, revision: Schema.Natural },
    cursor: Schema.Natural,
    page: success,
    items: (page) => page,
    key: ({ revision }) => `${revision}`,
    next: (page) =>
      Arr.last(page).pipe(
        Option.map(({ revision }) => revision),
        Option.filter((revision) => revision > 1)
      ),
    staleTime: "1 minute",
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      LouverClient,
      (client) =>
        ({ environmentId, flagId, projectId }, before) =>
          UiRpc.wrap(
            client["flags.history"]({
              environmentId,
              flagId,
              projectId,
              ...Option.match(before, {
                onNone: () => ({}),
                onSome: (revision) => ({ before: revision }),
              }),
            })
          )
    )
  );
}
