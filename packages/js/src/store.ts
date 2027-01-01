import type { FlagDefinition } from "@louver/core/definition";
import type { ServedFlags, ServedUpdate } from "@louver/core/evaluation";
import type { Json } from "@louver/core/json";
import type { WrittenContext } from "@louver/core/ruleset/context";

import type { ConnectionOptions } from "./follow-flags.ts";
import { followFlags } from "./follow-flags.ts";

const longestWait = 5000;

/** The settings of a connection to Louver. */
export interface StoreOptions extends ConnectionOptions {
  /** The result of `forClient` on the server. With it, the first render has the correct values. */
  readonly initial?: ServedFlags | undefined;
  /** Called when the connection is lost, Louver does not answer at `url`, or it rejects the SDK key. If the same error comes back at each new attempt, it is called only once, until new flags arrive. The flags keep their values. By default, the client writes a warning to the console. */
  readonly onError?: ((error: Error) => void) | undefined;
}

/**
 * Reads one flag and gets its changes.
 *
 * @typeParam Value - The type of the flag.
 */
export interface FlagObserver<Value> {
  /** Returns the same reference until the value changes. */
  readonly get: () => Value;
  /** Returns the value from `initial`. */
  readonly getInitial: () => Value;
  /** Calls the listener with the new value each time the flag changes. Returns a function that ends the subscription. */
  readonly subscribe: (listener: (value: Value) => void) => () => void;
}

/** Holds the flags of one context at a time. Create it with `createStore`. */
export interface Store {
  /** Loads the flags of a context and gets changes. The promise resolves when the first flags arrive, or after 5 seconds. If no flags arrive for a new context, the flags change to their default values. */
  readonly connect: (context: WrittenContext) => Promise<void>;
  readonly disconnect: () => void;
  readonly observe: <Value>(flag: FlagDefinition<Value>) => FlagObserver<Value>;
}

interface Observers {
  readonly get: <Value>(
    flag: FlagDefinition<Value>
  ) => FlagObserver<Value> | undefined;
  readonly set: <Value>(
    flag: FlagDefinition<Value>,
    observer: FlagObserver<Value>
  ) => object;
}

/**
 * Makes the `onError` of an app that has none.
 *
 * @param place - Where the flags come from.
 * @returns A function that writes a warning to the console.
 */
export const warnAbout = (place: string) => (error: Error | string) => {
  // oxlint-disable-next-line no-console -- The default for apps without `onError`.
  console.warn(`Louver has a problem with the flags from ${place}:`, error);
};

const makeValues = (initial: ServedFlags | undefined) => {
  const listeners = new Set<() => void>();
  const values = new Map(Object.entries(initial?.flags ?? {}));

  const update = ({ flags, removed = [...values.keys()] }: ServedUpdate) => {
    for (const key of removed) {
      if (!Object.hasOwn(flags, key)) {
        values.delete(key);
      }
    }

    for (const [key, value] of Object.entries(flags)) {
      if (JSON.stringify(values.get(key)) !== JSON.stringify(value)) {
        values.set(key, value);
      }
    }

    for (const listener of listeners) {
      queueMicrotask(() => {
        if (listeners.has(listener)) {
          listener();
        }
      });
    }
  };

  return { listeners, update, values };
};

/**
 * Keeps the current flags of one context.
 *
 * @returns The store. Call `connect` to load the flags.
 */
export const createStore = ({
  initial,
  url,
  onError = warnAbout(url),
  ...options
}: StoreOptions) => {
  const { listeners, update, values } = makeValues(initial);
  const initialValues = new Map(values);
  const cache = new WeakMap();
  const observers: Observers = cache;
  let currentContext: string | undefined;
  let shownContext: string | undefined;
  let stop: ((next?: Promise<undefined>) => Promise<void>) | undefined;

  const connect = async (context: WrittenContext) => {
    const loaded = Promise.withResolvers<undefined>();
    const key = JSON.stringify(context);

    currentContext = key;

    shownContext ??= key;

    const finish = () => {
      clearTimeout(timer);

      loaded.resolve(undefined);
    };

    const finishWithoutAnswer = () => {
      if (shownContext !== currentContext) {
        shownContext = currentContext;

        update({ flags: {} });
      }

      finish();
    };

    const timer = setTimeout(finishWithoutAnswer, longestWait);

    const stopFollowing = followFlags({
      ...options,
      url,
      context,
      onError,
      onFlags: (served) => {
        shownContext = key;

        update(served);

        finish();
      },
      onRefused: finishWithoutAnswer,
    });

    const stopPrevious = stop;

    stop = async (next) => {
      stopFollowing();

      await next;

      finish();
    };

    void stopPrevious?.(loaded.promise);

    await loaded.promise;
  };

  const makeObserver = <Value>(flag: FlagDefinition<Value>) => {
    const parse = (raw: Json | undefined) => {
      const value = raw === undefined ? raw : flag.parse(raw);

      if (value === undefined) {
        return flag.default;
      }

      return value;
    };

    const makeReader = () => {
      let latest:
        | { readonly raw: Json | undefined; readonly value: Value }
        | undefined;

      return (raw: Json | undefined) => {
        if (!latest || latest.raw !== raw) {
          latest = { raw, value: parse(raw) };
        }

        return latest.value;
      };
    };

    const initialRaw = initialValues.get(flag.key);
    const readInitial = makeReader();
    const read = makeReader();
    const getInitial = () => readInitial(initialRaw);

    const get = () => {
      const raw = values.get(flag.key);

      return raw === initialRaw ? getInitial() : read(raw);
    };

    return {
      get,
      getInitial,
      subscribe: (listener: (value: Value) => void) => {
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
  };

  const store: Store = {
    connect,

    disconnect: () => {
      void stop?.();
    },

    observe: (flag) => {
      const known = observers.get(flag);

      if (known !== undefined) {
        return known;
      }

      const observer = makeObserver(flag);

      observers.set(flag, observer);

      return observer;
    },
  };

  return store;
};
