import * as Arr from "effect/Array";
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

/** Runs this with the storage of the browser. It fails if the browser blocks the storage, or if it is full. */
export const useStorage = <A>(run: (storage: Storage) => A) =>
  BrowserStorage.pipe(
    Effect.flatMap(({ storage }) => storage),
    Effect.flatMap((storage) =>
      Effect.try({
        catch: () => new StorageBlocked(),
        try: () => run(storage),
      })
    )
  );

/** The keys of everything that the browser keeps. */
export const allKeys = (storage: Storage) =>
  Arr.flatMap(Arr.range(0, storage.length), (index) =>
    Arr.fromNullishOr(storage.key(index))
  );

/** Removes each entry for which `isMatch` says yes. It does nothing if the browser blocks the storage. */
export const removeMatching = (
  isMatch: (stored: { readonly key: string; readonly text: string }) => boolean
) =>
  useStorage((storage) => {
    const keys = Arr.filter(allKeys(storage), (key) =>
      isMatch({ key, text: storage.getItem(key) ?? "" })
    );

    for (const key of keys) {
      storage.removeItem(key);
    }
  }).pipe(Effect.ignore);
