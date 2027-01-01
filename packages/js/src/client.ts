import type { FlagDefinition } from "@louver/core/definition";
import type { AnyContext } from "@louver/core/description/any-context";
import type { WrittenContext } from "@louver/core/ruleset/context";

import type { StoreOptions } from "./store.ts";
import { createStore } from "./store.ts";

/**
 * The settings of `createClient`.
 *
 * @typeParam Context - What the app passes as the context.
 */
export interface ClientOptions<Context> extends StoreOptions {
  /** The user to evaluate flags for, for example `{ user: { key: "u1", plan: "pro" } }`. A kind or an attribute that is `undefined` counts as missing. */
  readonly context?: Context | undefined;
}

/** Reads the flags of one user and gets changes. Create it with `createClient`. */
export interface Client {
  /** Resolves when the first flags arrive, or after 5 seconds. Until flags arrive, each flag has its default value. */
  readonly ready: Promise<void>;
  /** Returns the current value of a flag, or its default value if Louver has none. */
  readonly get: <Value>(flag: FlagDefinition<Value>) => Value;
  /** Calls the listener with the new value each time the flag changes. Returns a function that ends the subscription. */
  readonly subscribe: <Value>(
    flag: FlagDefinition<Value>,
    listener: (value: Value) => void
  ) => () => void;
  /** Loads the flags of another user, for example after a login. The flags keep the values of the previous user until the promise resolves. A kind or an attribute that is `undefined` counts as missing. */
  readonly identify: <Context extends AnyContext<Context> = WrittenContext>(
    context: Context | WrittenContext
  ) => Promise<void>;
  /** Closes the connection permanently. The flags keep their last values. */
  readonly close: () => void;
}

/**
 * Creates a client that reads flags in browsers and in other runtimes that have `fetch`. It connects immediately and gets changes until you call `close`. A hidden browser tab gets no changes until a person returns to it.
 *
 * @returns The client. Wait for `ready` before you read the first flag.
 */
export const createClient = <
  Context extends AnyContext<Context> = WrittenContext,
>({
  context = {},
  ...options
}: ClientOptions<Context | WrittenContext>) => {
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
