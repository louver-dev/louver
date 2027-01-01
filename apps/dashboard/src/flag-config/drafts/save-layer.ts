import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Schema from "effect/Schema";
import type * as Command from "effect/ui/Command";
import * as UiRpc from "effect/ui/UiRpc";

import { asChange } from "#dashboard/api/server-error-news.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";

/**
 * The layer for a command that saves a draft. Every save ends with a result or an error, also when
 * the session is over or the answer makes no sense. So a draft never waits for ever.
 */
export const saveLayer = <
  Self,
  Key extends string,
  Args,
  Success extends Schema.Top,
  Failure,
  Group extends string,
>(
  save: Command.Service<
    Self,
    Key,
    Args,
    Success,
    false,
    Schema.Codec<Failure | UiRpc.UiRpcError>,
    Group
  > & { readonly layer: Layer.Layer<Self, never, LouverClient> }
) =>
  save
    .toLayer(
      Effect.map(
        save,
        (run) => (args: Args) =>
          run(args).pipe(
            asChange,
            Effect.catchDefect(() =>
              Effect.fail(new UiRpc.UiRpcError({ kind: "TransportError" }))
            )
          )
      )
    )
    .pipe(Layer.provide(save.layer), Layer.provide(LouverClient.layer));
