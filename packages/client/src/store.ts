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
  /** Hears about lost connections and a refused key. Without it they are warnings in the console. Flags keep their values either way. */
  readonly onError?: ((error: Error) => void) | undefined;
}

export interface FlagObserver<Value> {
  /** Returns the same reference until the value changes. */
  readonly get: () => Value;
  /** The value that came with the page. */
  readonly getInitial: () => Value;
  /** Calls the listener with the newest value each time it has changed. Returns a function that stops it. */
  readonly subscribe: (listener: (value: Value) => void) => () => void;
}

export interface Store {
  /** Loads the flags of a context and follows them. The promise ends with the first flags, and at the latest after 5 seconds. Without an answer for a new context, flags then have their defaults. */
  readonly connect: (context: EvaluationContext) => Promise<void>;
  readonly disconnect: () => void;
  readonly observe: <Value>(flag: FlagDefinition<Value>) => FlagObserver<Value>;
}

const warn = (error: Error) => {
  // oxlint-disable-next-line no-console -- Without onError nobody else hears about the error.
  console.warn("Louver has no connection, so flags do not change:", error);
};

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

  const replace = (served: ServedFlags) => {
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
  };

  return {
    listeners,
    replace,
    read: (key: string) => values.get(key),
    replaceWithNewer: (served: ServedFlags) => {
      if (served.version >= version) {
        replace(served);
      }
    },
  };
};

/** Holds the newest flags of one context. */
export const createStore = ({
  initial,
  onError = warn,
  ...options
}: StoreOptions) => {
  const { listeners, read, replace, replaceWithNewer } = makeValues(initial);
  const initialValues = new Map(Object.entries(initial?.flags ?? {}));
  let currentContext: string | undefined;
  let shownContext: string | undefined;
  let stop: ((next?: Promise<undefined>) => void) | undefined;

  const start = (context: EvaluationContext) => {
    const loaded = Promise.withResolvers<undefined>();
    const key = JSON.stringify(context);

    currentContext = key;
    shownContext ??= key;

    const show = (served: ServedFlags) => {
      if (shownContext === key) {
        replaceWithNewer(served);
      } else {
        shownContext = key;
        replace(served);
      }
    };

    const finish = () => {
      clearTimeout(timer);
      loaded.resolve(undefined);
    };

    const finishAfter = async (next: Promise<undefined>) => {
      await next;
      finish();
    };

    const finishWithoutAnswer = () => {
      if (shownContext !== currentContext) {
        shownContext = currentContext;
        replace({ flags: {}, version: 0 });
      }

      finish();
    };

    const timer = setTimeout(finishWithoutAnswer, longestWait);

    const stopFollowing = followFlags({
      ...options,
      context,
      onError,
      onFlags: (served) => {
        show(served);
        finish();
      },
      onRefused: finishWithoutAnswer,
    });

    stop = (next) => {
      stopFollowing();

      if (next === undefined) {
        finish();
      } else {
        void finishAfter(next);
      }
    };

    return loaded;
  };

  const store: Store = {
    connect: async (context) => {
      const stopPrevious = stop;
      const loaded = start(context);

      stopPrevious?.(loaded.promise);
      await loaded.promise;
    },

    disconnect: () => {
      stop?.();
    },

    observe: <Value>(flag: FlagDefinition<Value>) => {
      const parse = (raw: Json | undefined) => {
        const value = raw === undefined ? undefined : flag.parse(raw);

        if (value === undefined) {
          return flag.default;
        }

        return value;
      };

      const initialRaw = initialValues.get(flag.key);
      let first: { readonly value: Value } | undefined;

      let latest:
        | { readonly raw: Json | undefined; readonly value: Value }
        | undefined;

      const getInitial = () => {
        first ??= { value: parse(initialRaw) };

        return first.value;
      };

      const get = () => {
        const raw = read(flag.key);

        if (raw === initialRaw) {
          return getInitial();
        }

        if (latest === undefined || latest.raw !== raw) {
          latest = { raw, value: parse(raw) };
        }

        return latest.value;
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
    },
  };

  return store;
};
