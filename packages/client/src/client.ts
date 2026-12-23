import type { EvaluationContext } from "@louver/core/context";
import type { FlagDefinition } from "@louver/core/definition";

import type { StoreOptions } from "#client/store.ts";
import { createStore } from "#client/store.ts";

export interface ClientOptions extends StoreOptions {
  /** Who uses the app, for example `{ user: { key: "u1", plan: "pro" } }`. */
  readonly context?: EvaluationContext | undefined;
}

export interface Client {
  /** Ends with the first flags. Without an answer it ends after 5 seconds, and flags have their defaults. */
  readonly ready: Promise<void>;
  readonly get: <Value>(flag: FlagDefinition<Value>) => Value;
  /** Calls the listener with the newest value each time the flag has changed. Returns a function that stops it. */
  readonly subscribe: <Value>(
    flag: FlagDefinition<Value>,
    listener: (value: Value) => void
  ) => () => void;
  /** Switches to another user, for example after a login. Until the promise ends, flags have the values of the previous one. */
  readonly identify: (context: EvaluationContext) => Promise<void>;
  /** Ends the connection for good. Flags keep their values. */
  readonly close: () => void;
}

/** Reads flags in browsers and everywhere else that has `fetch`. It connects right away and follows changes until `close`. */
export const createClient = ({ context = {}, ...options }: ClientOptions) => {
  const { connect, disconnect, observe } = createStore(options);
  let isClosed = false;

  const client: Client = {
    close: () => {
      isClosed = true;
      disconnect();
    },
    get: (flag) => observe(flag).get(),
    identify: async (next) => {
      if (!isClosed) {
        await connect(next);
      }
    },
    ready: connect(context),
    subscribe: (flag, listener) => observe(flag).subscribe(listener),
  };

  return client;
};
