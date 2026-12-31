import * as Schema from "effect/Schema";

import { EnvironmentIdSchema } from "#contracts/id.ts";

/** The page that the browser has is still right in this `version` of the project. */
export const SamePageSchema = Schema.TaggedStruct("Same", {
  version: Schema.String,
});

/** The page that the browser has is still right. It is for a list that belongs to no project. */
export const SameSchema = Schema.TaggedStruct("Same", {});

/** What every page of a list says about the whole list. */
export const ListPageSchema = Schema.Struct({
  /** How many things fit the question. */
  count: Schema.Natural,
  /** It names what the page shows, so it stays the same when something else changes. */
  digest: Schema.String,
  /** How many things there are without a question. */
  total: Schema.Natural,
});

/** What every page of a list of a project says besides. */
export const ProjectPageSchema = Schema.Struct({
  ...ListPageSchema.fields,
  /** All environments of the project. They are missing for a project that has nothing to list. */
  environmentIds: Schema.Array(EnvironmentIdSchema).pipe(
    Schema.OptionFromOptionalKey
  ),
  /** It names the state of the project. */
  version: Schema.String,
});

/** The largest part of a list that a page can ask for. */
export const mostRows = 6400;

/** How many rows of a list a page can ask for at once. */
export const RowCountSchema = Schema.Int.check(
  Schema.isBetween({ maximum: mostRows, minimum: 1 })
);
