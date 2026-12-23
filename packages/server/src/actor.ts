import * as Context from "effect/Context";

export const Actor = Context.Reference<string | null>("@louver/server/actor", {
  defaultValue: () => null,
});
