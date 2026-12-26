import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

/** The browser blocks its storage, or the storage is full. */
export class StorageBlocked extends Schema.TaggedError<
  StorageBlocked,
  { readonly brand: unique symbol }
>()("StorageBlocked", {}) {}

/** The storage that all tabs of the browser share, and where a tab hears of the others. Reading `storage` fails when the browser blocks it. */
export const BrowserStorage = Context.Reference<{
  readonly events: EventTarget;
  readonly storage: Effect.Effect<Storage, StorageBlocked>;
}>("@louver/dashboard/session/browser-storage/BrowserStorage", {
  defaultValue: () =>
    Predicate.hasProperty(globalThis, "window")
      ? {
          events: globalThis.window,
          storage: Effect.try({
            catch: () => new StorageBlocked(),
            try: () => globalThis.window.localStorage,
          }),
        }
      : {
          events: new EventTarget(),
          storage: Effect.fail(new StorageBlocked()),
        },
});
