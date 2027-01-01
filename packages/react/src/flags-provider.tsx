"use client";

import type { WrittenContext } from "@louver/core/ruleset/context";
import type { AnyContext, StoreOptions } from "@louver/js/store";
import { createStore } from "@louver/js/store";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { StoreContext } from "./store-context.ts";

const nobody = {};

const readContext: (written: string) => WrittenContext = JSON.parse;

/**
 * The settings of `FlagsProvider`.
 *
 * @typeParam Context - What the app passes as the context.
 */
export interface FlagsProviderProps<Context> extends StoreOptions {
  readonly children: ReactNode;
  /** The user to evaluate flags for, for example `{ user: { key: "u1", plan: "pro" } }`. A kind or an attribute that is `undefined` counts as missing. */
  readonly context?: Context | undefined;
}

/**
 * Provides the flags to `useFlag`. When `context` changes, for example after a login, it loads the flags of the new user. It reads all other props only once.
 *
 * Until the new flags arrive, the page shows the flags of the previous user. If they do not arrive within 5 seconds after the last change of `context`, it shows the default values. To show the default values at once, pass a `key` for each user, for example `<FlagsProvider key={user?.id} …>`. React then starts all children again, so they lose their state. If you also pass `initial`, the page shows those values until the new flags arrive, so pass the values of the new user.
 *
 * @returns The children, with access to the flags.
 */
export const FlagsProvider = <
  Context extends AnyContext<Context> = WrittenContext,
>({
  children,
  context = nobody,
  ...options
}: FlagsProviderProps<Context | WrittenContext>) => {
  const written = JSON.stringify(context);

  const [session, setSession] = useState(() => ({
    store: createStore(options),
    written,
  }));

  if (session.written !== written) {
    setSession({ ...session, written });
  }

  useEffect(() => {
    void session.store.connect(readContext(session.written));

    return session.store.disconnect;
  }, [session]);

  return <StoreContext value={session.store}>{children}</StoreContext>;
};
