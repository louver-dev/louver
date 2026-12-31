import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { BrowserStorage } from "#dashboard/session/browser-storage.ts";

const storageOf = (events: EventTarget, writes: number) => {
  const items = new Map<string, string>();
  let left = writes;

  const changed = (key: string) => {
    events.dispatchEvent(Object.assign(new Event("storage"), { key }));
  };

  return {
    clear: () => {
      items.clear();
    },
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size;
    },
    removeItem: (key) => {
      if (items.delete(key)) {
        changed(key);
      }
    },
    setItem: (key, value) => {
      if (left === 0) {
        throw new DOMException("Full", "QuotaExceededError");
      }

      left -= 1;

      items.set(key, value);

      changed(key);
    },
  } satisfies Storage;
};

/** An empty storage that all pages of a test share, like the tabs of a browser. It is full after this number of `writes`. */
export const browserStorage = ({
  writes = Number.POSITIVE_INFINITY,
}: { readonly writes?: number } = {}) =>
  Layer.effect(
    BrowserStorage,
    Effect.sync(() => {
      const events = new EventTarget();

      return { events, storage: Effect.succeed(storageOf(events, writes)) };
    })
  );

/** The storage of the browser in a test. */
export const openStorage = Effect.flatMap(
  BrowserStorage,
  ({ storage }) => storage
);
