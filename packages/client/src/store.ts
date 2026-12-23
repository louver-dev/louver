import type { EvaluationContext } from "@louver/core/context";
import type { FlagDefinition } from "@louver/core/definition";
import type { ServedFlags } from "@louver/core/evaluation";
import type { Json } from "@louver/core/flag";

import type { ConnectionOptions } from "#client/connection.ts";
import { followFlags } from "#client/connection.ts";

const longestWait = 5000;

export interface StoreOptions extends ConnectionOptions {
  /** The result of `forClient` on the server. The first render then has the final values. */
  readonly initial?: ServedFlags | undefined;
  /** Hears about lost connections and a refused key. Flags keep their values either way. */
  readonly onError?: ((error: Error) => void) | undefined;
}

export interface FlagObserver<Value> {
  /** Returns the same reference until the value changes. */
  readonly get: () => Value;
  /** The value that came with the page. */
  readonly getInitial: () => Value;
  /** Calls the listener with each new value. Returns a function that stops it. */
  readonly subscribe: (listener: (value: Value) => void) => () => void;
}

export interface Store {
  /** Replaces the connection. The promise ends with the first flags, and at the latest after 5 seconds. */
  readonly connect: (context: EvaluationContext) => Promise<void>;
  readonly disconnect: () => void;
  readonly observe: <Value>(flag: FlagDefinition<Value>) => FlagObserver<Value>;
}

const makeValues = (initial: ServedFlags | undefined) => {
  const listeners = new Set<() => void>();
  let version = initial?.version ?? 0;
  let values = new Map(Object.entries(initial?.flags ?? {}));

  const keepReference = (key: string, value: Json) => {
    const known = values.get(key);

    return JSON.stringify(known) === JSON.stringify(value)
      ? (known ?? value)
      : value;
  };

  return {
    listeners,
    accept: (served: ServedFlags) => {
      if (served.version < version) {
        return;
      }

      ({ version } = served);
      values = new Map(
        Object.entries(served.flags).map(([key, value]) => [
          key,
          keepReference(key, value),
        ])
      );

      for (const listener of listeners) {
        queueMicrotask(() => {
          if (listeners.has(listener)) {
            listener();
          }
        });
      }
    },
    read: (key: string) => values.get(key),
  };
};

/** Holds the newest flags of one context. */
export const createStore = ({ initial, onError, ...options }: StoreOptions) => {
  const { accept, listeners, read } = makeValues(initial);
  const initialValues = new Map(Object.entries(initial?.flags ?? {}));
  let stop: (() => void) | undefined;

  const store: Store = {
    connect: async (context) => {
      stop?.();

      const { promise, resolve } = Promise.withResolvers<unknown>();
      const timer = setTimeout(resolve, longestWait);

      stop = followFlags({
        ...options,
        context,
        onError: (error) => onError?.(error),
        onFlags: (served) => {
          accept(served);
          resolve(served);
        },
        onRefused: () => {
          resolve(context);
        },
      });

      await promise;
      clearTimeout(timer);
    },

    disconnect: () => {
      stop?.();
    },

    observe: (flag) => {
      const parse = (raw: Json | undefined) => {
        const value = raw === undefined ? undefined : flag.parse(raw);

        if (value === undefined) {
          return flag.default;
        }

        return value;
      };

      const first = parse(initialValues.get(flag.key));
      let latestRaw = read(flag.key);
      let latest = parse(latestRaw);

      const get = () => {
        const raw = read(flag.key);

        if (raw !== latestRaw) {
          latestRaw = raw;
          latest = parse(raw);
        }

        return latest;
      };

      return {
        get,
        getInitial: () => first,
        subscribe: (listener) => {
          let previous = get();

          const notify = () => {
            const value = get();

            if (value !== previous) {
              previous = value;
              listener(value);
            }
          };

          listeners.add(notify);

          return () => {
            listeners.delete(notify);
          };
        },
      };
    },
  };

  return store;
};
