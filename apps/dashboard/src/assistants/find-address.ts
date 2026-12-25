import * as Effect from "effect/Effect";
import * as Mount from "effect/ui/Mount";

/** Finds the address for assistants on the server that this page comes from. */
export const FindAddress = Mount.make(
  "FindAddress",
  {},
  ({ baseURI }: HTMLElement) =>
    Effect.sync(() => new URL("/louver/mcp", baseURI).href)
);
