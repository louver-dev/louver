"use client";

import { createStore } from "@louver/client/store";
import type { FlagDefinition } from "@louver/core/definition";
import type { Json } from "@louver/core/flag";
import type { ReactNode } from "react";
import { useMemo } from "react";

import { StoreContext } from "#react/store-context.ts";

/** Fixed values for tests and stories, without a network. Flags that are not listed have their default. */
export const TestFlagsProvider = <const Values extends readonly Json[]>({
  children,
  values,
}: {
  readonly children: ReactNode;
  readonly values: {
    readonly [Index in keyof Values]: readonly [
      FlagDefinition<Values[Index]>,
      Values[Index],
    ];
  };
}) => {
  const store = useMemo(
    () =>
      createStore({
        initial: {
          flags: Object.fromEntries(
            values.map(([{ key }, value]) => [key, value])
          ),
          version: 0,
        },
        sdkKey: "",
        url: "",
      }),
    [values]
  );

  return <StoreContext value={store}>{children}</StoreContext>;
};
