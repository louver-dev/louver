import * as Schema from "effect/Schema";

/** The page that the browser has is still right in this `version` of the project. */
export const SamePageSchema = Schema.TaggedStruct("Same", {
  version: Schema.String,
});

/** The largest part of a list that a page can ask for. */
export const mostRows = 6400;

/** How many rows of a list a page can ask for at once. */
export const RowCountSchema = Schema.Int.check(
  Schema.isBetween({ maximum: mostRows, minimum: 1 })
);
