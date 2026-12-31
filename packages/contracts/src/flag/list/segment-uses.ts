import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ProjectFlagSchema } from "#contracts/flag/flag.ts";
import { FlagStateSchema } from "#contracts/flag/serving.ts";
import { EnvironmentIdSchema } from "#contracts/id.ts";
import { RowCountSchema } from "#contracts/list/answer.ts";
import { SegmentRefSchema } from "#contracts/segment/segment.ts";

/** Asks which flags use a segment in their current rules. Without an `environmentId`, it asks for every environment. With `onlyOn`, it leaves out the flags that are off there. The answer has at most the first `rows` flags of each environment. */
export const UsesQuestionSchema = Schema.Struct({
  ...SegmentRefSchema.fields,
  environmentId: Schema.optionalKey(EnvironmentIdSchema),
  onlyOn: Schema.Boolean,
  rows: RowCountSchema,
});

const mostRowsEverywhere = 100;

/** What a page sends for `UsesQuestionSchema`: also the `digest` of the answer that it has, as `known`. A question about every environment can ask for at most 100 flags of each. */
export const UsesCallSchema = Schema.Struct({
  ...UsesQuestionSchema.fields,
  known: Schema.optionalKey(Schema.String),
}).check(
  Schema.makeFilter(
    ({ environmentId, rows }) =>
      environmentId !== undefined || rows <= mostRowsEverywhere,
    { expected: `at most ${mostRowsEverywhere} rows without an environment` }
  )
);

/**
 * The flags that use a segment. `places` has only the environments with such a flag. There, `count`
 * says how many use it, and `flags` has the first ones, each with its state in this environment.
 *
 * `version` names the state of the project. The `digest` names the places, so it stays the same when
 * something else changes.
 */
export const SegmentUsesSchema = Schema.TaggedStruct("Uses", {
  digest: Schema.String,
  places: Schema.Array(
    Schema.Struct({
      count: Schema.Natural,
      environmentId: EnvironmentIdSchema,
      flags: Schema.Array(
        Schema.Struct({
          ...Struct.pick(ProjectFlagSchema.fields, ["id", "key", "name"]),
          state: FlagStateSchema,
        })
      ),
    })
  ),
  version: Schema.String,
});
