"use client";

import { createStore } from "@louver/client/store";
import type { FlagDefinition } from "@louver/core/definition";
import { fixedValue } from "@louver/core/definition";
import type { Json } from "@louver/core/flag";
import type { ReactNode } from "react";
import { useMemo } from "react";

import type { FlagReader } from "#react/store-context.ts";
import { StoreContext } from "#react/store-context.ts";

const withoutLouver = createStore({ sdkKey: "", url: "" });

/** Fixed values for tests and stories, without a network. List the same definitions that the app reads. All other flags have their default. */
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
      ({
        observe: (flag) => {
          const get = () => fixedValue(values, flag);

          return { ...withoutLouver.observe(flag), get, getInitial: get };
        },
      }) satisfies FlagReader,
    [values]
  );

  return <StoreContext value={store}>{children}</StoreContext>;
};
