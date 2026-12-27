"use client";

import type { FlagDefinition } from "@louver/core/definition";
import { useContext, useMemo, useSyncExternalStore } from "react";

import { StoreContext } from "./store-context.ts";

/**
 * Reads a flag in a component. The component renders again when the value changes.
 *
 * @param flag - The flag to read.
 * @returns The current value, or the default value if Louver has none.
 * @throws {@link Error} if no `FlagsProvider` is around the component.
 */
export const useFlag = <Value>(flag: FlagDefinition<Value>) => {
  const store = useContext(StoreContext);

  if (store === undefined) {
    throw new Error("useFlag needs a <FlagsProvider> around the component");
  }

  const { get, getInitial, subscribe } = useMemo(
    () => store.observe(flag),
    [flag, store]
  );

  return useSyncExternalStore(subscribe, get, getInitial);
};
