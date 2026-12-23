import type { EvaluationContext } from "@louver/core/context";
import type { FlagDefinition } from "@louver/core/definition";

import type { Store, StoreOptions } from "#client/store.ts";
import { createStore } from "#client/store.ts";

export interface ClientOptions extends StoreOptions {
  /** Who uses the app, for example `{ user: { key: "u1", plan: "pro" } }`. */
  readonly context?: EvaluationContext | undefined;
}

export interface Client {
  /** Ends with the first flags. Without an answer it ends after 5 seconds, and flags have their defaults. */
  readonly ready: Promise<void>;
  readonly get: <Value>(flag: FlagDefinition<Value>) => Value;
  /** Calls the listener with each new value of the flag. Returns a function that stops it. */
  readonly subscribe: <Value>(
    flag: FlagDefinition<Value>,
    listener: (value: Value) => void
  ) => () => void;
  /** Switches to another user, for example after a login. Until the promise ends, flags have the values of the previous one. */
  readonly identify: Store["connect"];
  readonly close: () => void;
}

/** Reads flags in browsers and everywhere else that has `fetch`. It connects right away and follows changes until `close`. */
export const createClient = ({ context = {}, ...options }: ClientOptions) => {
  const { connect, disconnect, observe } = createStore(options);

  return {
    close: disconnect,
    get: (flag) => observe(flag).get(),
    identify: connect,
    ready: connect(context),
    subscribe: (flag, listener) => observe(flag).subscribe(listener),
  } satisfies Client;
};
