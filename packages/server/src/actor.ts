import { Context } from "effect";

export const Actor = Context.Reference<string | null>("@louver/server/actor", {
  defaultValue: () => null,
});
