import { ManagementRpcs } from "@louver/rpc/management";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../../api/services/louver-client.ts";

const noAnswer = Effect.fail(new UiRpc.UiRpcError({ kind: "TransportError" }));

/**
 * Saves the configuration of a flag in an environment. Every save ends with a result or an error,
 * also when the session is over or the server does not answer. So a draft never waits for ever.
 */
export class RunSaveConfig extends UiRpc.CommandService<RunSaveConfig>()(
  "flags/SaveConfig",
  { client: LouverClient, group: ManagementRpcs, tag: "flags.saveConfig" }
) {
  static readonly live = this.toLayer(
    Effect.map(
      this,
      (save) => (config) =>
        save(config).pipe(
          Effect.timeoutOrElse({
            duration: "30 seconds",
            orElse: () => noAnswer,
          }),
          Effect.catchDefect(() => noAnswer)
        )
    )
  ).pipe(Layer.provide(this.layer), Layer.provide(LouverClient.layer));
}
