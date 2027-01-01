"use client";

import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { StoreOptions } from "@louver/js/store";
import { createStore } from "@louver/js/store";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { StoreContext } from "./store-context.ts";

const nobody = {};

/** The settings of `FlagsProvider`. */
export interface FlagsProviderProps extends StoreOptions {
  readonly children: ReactNode;
  /** The user to evaluate flags for, for example `{ user: { key: "u1", plan: "pro" } }`. */
  readonly context?: EvaluationContext | undefined;
}

/**
 * Provides the flags to `useFlag`. When `context` changes, for example after a login, it loads the flags of the new user. It reads all other props only once.
 *
 * @returns The children, with access to the flags.
 */
export const FlagsProvider = ({
  children,
  context = nobody,
  ...options
}: FlagsProviderProps) => {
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
