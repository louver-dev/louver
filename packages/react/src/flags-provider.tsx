"use client";

import type { ClientOptions } from "@louver/client";
import { createStore } from "@louver/client/store";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";

import { StoreContext } from "#react/store-context.ts";

const nobody = {};

/** Gives `useFlag` its values. A new `context`, for example after a login, loads the flags of that user. All other options are read once. */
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
