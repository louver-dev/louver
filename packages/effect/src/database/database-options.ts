import type { ChangeRecord } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";
import type * as Effect from "effect/Effect";

/**
 * Two effects that an app writes for its own database. They can use the services of the app, for example its SQL client. If the layer closes while one of them runs, Louver interrupts it, and the layer waits for its cleanup.
 *
 * @typeParam LoadError - The errors of `load`.
 * @typeParam LoadServices - The services that `load` uses.
 * @typeParam SaveError - The errors of `save`.
 * @typeParam SaveServices - The services that `save` uses.
 */
export interface Database<
  LoadError = unknown,
  LoadServices = never,
  SaveError = LoadError,
  SaveServices = LoadServices,
> {
  /** Returns the saved flags as an object that came from JSON, or `undefined` or `null` if there are none yet. Read the main database and not a copy of it, because a copy can be behind. Then a change can end without an effect. All users share the answer, so do not use the transaction of one of them in it. Do not read a flag in it, because that would wait for this load. */
  readonly load: Effect.Effect<unknown, LoadError, LoadServices>;
  /** Stores `next`, but only if the stored version is `next.version - 1`, or if there are no flags yet and `next.version` is 1. Returns whether it stored them. On `false`, Louver loads the flags again and repeats the change. Check and store in one step, for example with `UPDATE … WHERE version = …`, so that no change of another process gets lost. If it always returns `true`, changes get lost without an error. Do not change a flag in it, because that would wait for this change. `change` says who changed what, for a history in your app. Stop all changes while you restore the database from a backup. Changes that run at that moment can get lost. */
  readonly save: (
    next: SavedFlags,
    change: ChangeRecord
  ) => Effect.Effect<boolean, SaveError, SaveServices>;
}

/**
 * The settings of `layer` for flags in the database of your app.
 *
 * @typeParam LoadError - The errors of `load`.
 * @typeParam LoadServices - The services that `load` uses.
 * @typeParam SaveError - The errors of `save`.
 * @typeParam SaveServices - The services that `save` uses.
 */
export interface DatabaseOptions<
  LoadError,
  LoadServices,
  SaveError,
  SaveServices,
> {
  /** Where your app keeps the flags. */
  readonly database: Database<LoadError, LoadServices, SaveError, SaveServices>;
  /** Leave it out if you pass `database`. */
  readonly url?: never;
  /** Leave it out if you pass `database`. */
  readonly sdkKey?: never;
  /** After this time, the next `get` loads the flags again in the background. While a browser or another service is connected, Louver loads them each time after this time, for all connections together, but at most once per second. Defaults to 5. Anything but a number of 0 or more stops the layer with a `RangeError`. */
  readonly refreshSeconds?: number | undefined;
}
