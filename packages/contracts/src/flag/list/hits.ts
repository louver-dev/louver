import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { EntityKeySchema } from "#contracts/key.ts";

import { ListedFlagSchema } from "./answer.ts";
import { FlagQuestionSchema } from "./question.ts";

const mostOpened = 100;

/** A search for a flag in one environment, from any page. `current` is the flag on the page, and `opened` are the keys of the flags that the person opened, the last one first. */
export const HitsQuestionSchema = Schema.Struct({
  ...Struct.pick(FlagQuestionSchema.fields, [
    "environmentId",
    "language",
    "projectId",
    "query",
  ]),
  current: Schema.optionalKey(EntityKeySchema),
  opened: Schema.Array(EntityKeySchema).check(Schema.isMaxLength(mostOpened)),
});

/**
 * The flags that a search offers. With a query, they are the best `hits`, and `total` says how many
 * there are. Without one, they are the last `opened` flags and the last `changed` ones. The current
 * flag comes last in a search, and never without a query. `version` names the state of the project.
 */
export const FlagHitsSchema = Schema.Struct({
  groups: Schema.Array(
    Schema.Struct({
      kind: Schema.Literals(["changed", "hits", "opened"]),
      rows: Schema.Array(ListedFlagSchema),
    })
  ),
  total: Schema.Natural,
  version: Schema.String,
});
