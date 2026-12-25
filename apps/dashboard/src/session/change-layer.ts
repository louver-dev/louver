import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Schema from "effect/Schema";
import type * as Command from "effect/ui/Command";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../api/services/louver-client.ts";

/**
 * The layer for a change that only a signed-in user can make:
 * `Component.provide(changeLayer(RunCreateProject))`. When the session is over, the workspace leads
 * to the sign-in and back, and the component that made the change gets no message. A server that does
 * not answer for 30 seconds counts as a lost connection, so no form waits for ever.
 */
export const changeLayer = <
  Self,
  Key extends string,
  Args,
  Success extends Schema.Top,
  Failure extends { readonly _tag: string },
  Group extends string,
>(
  change: Command.Service<
    Self,
    Key,
    Args,
    Success,
    false,
    Schema.Codec<Failure | UiRpc.UiRpcError | Unauthorized>,
    Group
  > & { readonly layer: Layer.Layer<Self, never, LouverClient> }
) =>
  change
    .toLayer(
      Effect.map(
        change,
        (run) => (args: Args) =>
          run(args).pipe(
            Effect.tapErrorTag("Unauthorized", () => Effect.interrupt),
            Effect.timeoutOrElse({
              duration: "30 seconds",
              orElse: () =>
                Effect.fail(new UiRpc.UiRpcError({ kind: "TransportError" })),
            })
          )
      )
    )
    .pipe(Layer.provide(change.layer), Layer.provide(LouverClient.layer));
