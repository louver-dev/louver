import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Schema from "effect/Schema";
import type * as Command from "effect/ui/Command";
import type * as Query from "effect/ui/Query";
import type * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../api/services/louver-client.ts";

/**
 * The layer for a change that only a signed-in user can make:
 * `Component.provide(changeLayer(RunCreateProject))`. When the session is over, the workspace leads
 * to the sign-in and back, and the component that made the change gets no message.
 *
 * `reload` runs after every other answer, whether the change worked or not. With it, the change goes
 * on when the person leaves the component that made it, so no page keeps what is not true any more.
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
  > & { readonly layer: Layer.Layer<Self, never, LouverClient> },
  reload?: Effect.Effect<void, never, Query.Cache>
) =>
  change
    .toLayer(
      Effect.map(change, (run) => (args: Args) => {
        const answer = run(args).pipe(
          Effect.tapErrorTag("Unauthorized", () => Effect.interrupt)
        );

        return reload === undefined
          ? answer
          : answer.pipe(
              Effect.tap(reload),
              Effect.tapError(() => reload),
              Effect.uninterruptible
            );
      })
    )
    .pipe(Layer.provide(change.layer), Layer.provide(LouverClient.layer));
