import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Mount from "effect/ui/Mount";

/** Finds the full address of `path` on the server that this page comes from, for a text that people copy. */
export const FindAddress = Mount.make(
  "FindAddress",
  { args: { path: Schema.String } },
  ({ baseURI }: HTMLElement, { path }) =>
    Effect.sync(() => new URL(path, baseURI).href)
);
