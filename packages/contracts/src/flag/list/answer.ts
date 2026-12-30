import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ProjectFlagSchema } from "#contracts/flag/flag.ts";
import { FlagStateSchema } from "#contracts/flag/serving.ts";
import { EntityKeySchema } from "#contracts/key.ts";

import { SortSchema } from "./question.ts";

/** A flag as a list shows it, in one environment. */
export const ListedFlagSchema = Schema.Struct({
  ...Struct.pick(ProjectFlagSchema.fields, ["id", "key", "name", "tags"]),
  changedAt: Schema.Date,
  /** The name of the person who changed the flag last, if somebody has configured it. */
  changedBy: Schema.OptionFromOptionalKey(Schema.String),
  /** The name of who looks after the flag. It is empty for nobody. */
  maintainer: Schema.String,
  /** Where the words of the search are that are neither in the name nor in the key. */
  reasons: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["description", "maintainer", "tag", "variant"]),
      text: Schema.String,
    })
  ),
  serving: Schema.Struct({
    dividedBy: Schema.OptionFromOptionalKey(Schema.String),
    hasTargets: Schema.Boolean,
    rules: Schema.Natural,
    shares: Schema.Array(
      Schema.Struct({
        share: Schema.Finite,
        tone: Schema.Literals(["green", "rust", "sky", "stone"]),
        variant: Schema.String,
      })
    ),
    state: FlagStateSchema,
  }),
  /** The values are `other`, unless the flag only turns something on and off. */
  variants: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.optionalKey(Schema.String),
      value: Schema.Union([Schema.Boolean, Schema.Literal("other")]),
    })
  ),
});

/** Some values of a filter. `count` says how many flags a person gets with the value, and `total` how many values there are. The `label` is empty for flags that nobody looks after. */
export const FilterOptionsSchema = Schema.Struct({
  options: Schema.Array(
    Schema.Struct({
      count: Schema.Natural,
      label: Schema.String,
      value: Schema.String,
    })
  ),
  total: Schema.Natural,
});

const { literals: states } = FlagStateSchema;

/**
 * The first rows of a flag list, and what stands around them. `count` is how many flags fit, and
 * `total` how many the project has. `beyond` counts the flags that only the search finds. `best` is
 * the key of the first flag that a search finds.
 *
 * A list without groups has one group without a state. `states`, `tags` and `maintainers` are the
 * options of the filters. The last two have only the first options, the picked ones and the one for
 * flags that nobody looks after.
 *
 * `version` names the state of the project. The `digest` names what the page shows, so it stays the
 * same when something else changes.
 */
export const FlagPageSchema = Schema.TaggedStruct("Page", {
  beyond: Schema.Natural,
  best: Schema.OptionFromOptionalKey(EntityKeySchema),
  count: Schema.Natural,
  digest: Schema.String,
  groups: Schema.Array(
    Schema.Struct({
      count: Schema.Natural,
      state: Schema.OptionFromOptionalKey(FlagStateSchema),
    })
  ),
  isGrouped: Schema.Boolean,
  maintainers: FilterOptionsSchema,
  rows: Schema.Array(ListedFlagSchema),
  sort: SortSchema,
  states: Schema.Record(Schema.Literals(states), Schema.Natural),
  tags: FilterOptionsSchema,
  total: Schema.Natural,
  version: Schema.String,
});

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
