import type { FlagDefinition } from "@louver/core/definition";
import { useFlag } from "@louver/react";
import type { ReactElement } from "react";

/** Draws the value of a flag with `children`. */
export const ShowFlag = <Value,>({
  children,
  flag,
}: {
  readonly children: (value: Value) => ReactElement;
  readonly flag: FlagDefinition<Value>;
}) => children(useFlag(flag));
