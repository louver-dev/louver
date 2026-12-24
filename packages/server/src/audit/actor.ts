import * as Context from "effect/Context";
import * as Fn from "effect/Function";

export const Actor = Context.Reference<string | undefined>(
  "@louver/server/audit/actor",
  {
    defaultValue: Fn.constUndefined,
  }
);
