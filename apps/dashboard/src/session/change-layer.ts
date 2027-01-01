import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import type * as Schema from "effect/Schema";
import type * as Command from "effect/ui/Command";
import type * as UiRpc from "effect/ui/UiRpc";

import { asChange } from "#dashboard/api/server-error-news.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";

import { TabEvents } from "./tab-events.ts";
import type { TabEvent } from "./tab-events.ts";
import { tellUnsaved } from "./take-back.ts";

/**
 * The layer for a change that only a signed-in user can make:
 * `Component.provide(changeLayer(RunCreateProject))`. When the session is over, the workspace leads
 * to the sign-in and back, and the component that made the change gets no message.
 *
 * A change that has started goes on when the person leaves the component that made it. Name what it makes
 * stale in the `invalidates` of the command, which also counts for a change that failed or got no answer:
 * so no page keeps what is not true any more. When it did not work and the person has left, the tab says so.
 * `event` is what the rest of the tab hears about a change that worked.
 *
 * A change that takes something away also worked when somebody else was faster. Name the errors that say
 * so in `asDone`: `Effect.catchTag("FlagNotFound", () => Effect.void)`. Leave `ProjectNotFound` out for
 * something in a project: the server also answers that to somebody who cannot see the project any more.
 * `isConfirmed` tells `event` that the server made the change itself, and gave none of these errors.
 *
 * Use `isRead` for a command that only loads something: it stops when nobody waits for it.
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
  options: {
    readonly asDone?: typeof Fn.identity<
      Effect.Effect<
        Success["Type"],
        Failure | UiRpc.UiRpcError | Unauthorized,
        Command.FrameworkService
      >
    >;
    readonly event?: (
      args: Args,
      about: { readonly isConfirmed: boolean }
    ) => typeof TabEvent.Type;
    readonly isRead?: boolean;
  } = {}
) =>
  change
    .toLayer(
      Effect.gen(function* () {
        const run = yield* change;
        const { asDone = Fn.identity, event, isRead = false } = options;
        const { tell } = yield* TabEvents;

        const sayDone = (args: Args, isConfirmed: boolean) =>
          event === undefined
            ? Effect.void
            : tell(event(args, { isConfirmed }));

        return (args: Args) =>
          run(args).pipe(
            isRead ? Fn.identity : asChange,
            Effect.tapErrorTag("Unauthorized", () => Effect.interrupt),
            Effect.tap(sayDone(args, true)),
            Effect.catch(
              Fn.flow(Effect.fail, asDone, Effect.tap(sayDone(args, false)))
            ),
            isRead ? Fn.identity : tellUnsaved
          );
      })
    )
    .pipe(Layer.provide(change.layer), Layer.provide(LouverClient.layer));
