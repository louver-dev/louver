"use client";

import type { ClientOptions } from "@louver/client";
import { createStore } from "@louver/client/store";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { StoreContext } from "#react/store-context.ts";

const nobody = {};

/**
 * Provides the flags to `useFlag`. When `context` changes, for example after a login, it loads the flags of the new user. It reads all other props only once.
 *
 * @returns The children, with access to the flags.
 */
export const FlagsProvider = ({
  children,
  context = nobody,
  ...options
}: ClientOptions & { readonly children: ReactNode }) => {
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
