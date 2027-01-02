import { ContextKeyRpcs } from "@louver/rpc/context-keys";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";

/** Finds every place with a key. Only the last search counts. It is a command and no query, so that no cache keeps the key of a person. */
export class RunSearch extends UiRpc.CommandService<RunSearch>()(
  "contextKeys/RunSearch",
  {
    client: LouverClient,
    group: ContextKeyRpcs,
    mode: "switch",
    tag: "contextKeys.search",
  }
) {
  static readonly live = changeLayer(this, { isRead: true });
}
