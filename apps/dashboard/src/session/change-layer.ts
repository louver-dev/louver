import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Schema from "effect/Schema";
import type * as Command from "effect/ui/Command";
import type * as Query from "effect/ui/Query";
import type * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "../api/services/louver-client.ts";
import { TabEvents } from "./tab-events.ts";
import type { TabEvent } from "./tab-events.ts";

/**
 * The layer for a change that only a signed-in user can make:
 * `Component.provide(changeLayer(RunCreateProject))`. When the session is over, the workspace leads
 * to the sign-in and back, and the component that made the change gets no message.
 *
 * `reload` runs after every other answer, whether the change worked or not. With it, the change goes
 * on when the person leaves the component that made it, so no page keeps what is not true any more.
 * `event` is what the rest of the tab hears about a change that worked.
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
  reload?: Effect.Effect<void, never, Query.Cache>,
  event?: (args: Args) => typeof TabEvent.Type
) =>
  change
    .toLayer(
      Effect.gen(function* () {
        const run = yield* change;
        const { tell } = yield* TabEvents;

        return (args: Args) => {
          const answer = run(args).pipe(
            Effect.tapErrorTag("Unauthorized", () => Effect.interrupt),
            Effect.tap(() =>
              event === undefined ? Effect.void : tell(event(args))
            )
          );

          return reload === undefined
            ? answer
            : answer.pipe(
                Effect.tap(reload),
                Effect.tapError(() => reload),
                Effect.uninterruptible
              );
        };
      })
    )
    .pipe(Layer.provide(change.layer), Layer.provide(LouverClient.layer));
