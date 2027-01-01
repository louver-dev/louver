import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { EnvironmentIdSchema, ProjectIdSchema } from "#contracts/id.ts";
import { isStorable } from "#contracts/text/text.ts";

const longestQuery = 1000;

/** What a list searches for when a person typed this text. */
export const queryOf = (typed: string) =>
  Fn.pipe(
    typed,
    Str.trim,
    Str.takeLeft(longestQuery),
    Str.replaceAll(/\p{Surrogate}/gu, ""),
    Str.trim
  );

/** What every list needs to know for a search. The `language` decides how names are sorted. */
export const SearchQuestionSchema = Schema.Struct({
  language: Schema.Literals(["de", "en"]),
  query: Schema.String.check(isStorable, Schema.isMaxLength(longestQuery)),
});

/** A search for the first `rows` of a list. */
export type FirstRows = typeof SearchQuestionSchema.Type & {
  readonly rows: number;
};

/** What a list needs to know when it shows something of a project in one environment, and has a search. */
export const ListQuestionSchema = Schema.Struct({
  ...SearchQuestionSchema.fields,
  environmentId: EnvironmentIdSchema,
  projectId: ProjectIdSchema,
});
