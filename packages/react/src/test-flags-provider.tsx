"use client";

import { createStore } from "@louver/client/store";
import type { FixedValues } from "@louver/core/definition";
import { fixedValue } from "@louver/core/definition";
import type { ReactNode } from "react";
import { useMemo } from "react";

import type { FlagReader } from "#react/store-context.ts";
import { StoreContext } from "#react/store-context.ts";

const withoutLouver = createStore({ sdkKey: "", url: "" });

/**
 * Provides fixed values in tests and stories. Pass the same flag objects that your components read. All other flags have their default value.
 *
 * @returns The children, with access to the fixed values.
 */
export const TestFlagsProvider = <Values extends readonly unknown[]>({
  children,
  values,
}: {
  readonly children: ReactNode;
  readonly values: FixedValues<Values>;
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
