"use client";

import type { WrittenContext } from "@louver/core/ruleset/context";
import type { AnyContext, StoreOptions } from "@louver/js/store";
import { createStore } from "@louver/js/store";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { StoreContext } from "./store-context.ts";

const nobody = {};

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
 * @returns The children, with access to the flags.
 */
export const FlagsProvider = <
  Context extends AnyContext<Context> = WrittenContext,
>({
  children,
  context = nobody,
  ...options
}: FlagsProviderProps<Context | WrittenContext>) => {
  const [session, setSession] = useState(() => ({
    context,
    store: createStore(options),
  }));

  if (JSON.stringify(session.context) !== JSON.stringify(context)) {
    setSession({ ...session, context });
  }

  useEffect(() => {
    void session.store.connect(session.context);

    return session.store.disconnect;
  }, [session]);

  return <StoreContext value={session.store}>{children}</StoreContext>;
};
