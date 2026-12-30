import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { isSearch } from "#contracts/flag/search.ts";
import { FlagStateSchema } from "#contracts/flag/serving.ts";
import { EnvironmentIdSchema, ProjectIdSchema } from "#contracts/id.ts";
import { isStorable } from "#contracts/text.ts";

import { FilterValuesSchema } from "./filter-values.ts";

/** The filters of the flag list, in their order on the page. */
export const FilterNameSchema = Schema.Literals(["state", "tag", "maintainer"]);

const SortColumnSchema = Schema.Literals([
  "auto",
  "changed",
  "maintainer",
  "name",
  "share",
  "tag",
]);

/** The direction and the column, such as `-name` for the names from Z to A. */
export const SortSchema = Schema.TemplateLiteralParser([
  Schema.Literals(["", "-"]),
  SortColumnSchema,
]);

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

/**
 * Which flags of a project a person wants to see in one environment, and in which order. Inside a
 * filter one value is enough, and all filters have to fit. An empty `maintainer` stands for flags
 * that nobody looks after. The `language` decides how names are sorted.
 */
export const FlagQuestionSchema = Schema.Struct({
  environmentId: EnvironmentIdSchema,
  projectId: ProjectIdSchema,
  group: Schema.Literals(["auto", "state"]),
  language: Schema.Literals(["de", "en"]),
  maintainer: FilterValuesSchema,
  query: Schema.String.check(isStorable, Schema.isMaxLength(longestQuery)),
  sort: SortSchema,
  state: Schema.Array(FlagStateSchema).check(
    Schema.isMaxLength(FlagStateSchema.literals.length)
  ),
  tag: FilterValuesSchema,
});

export type FlagQuestion = typeof FlagQuestionSchema.Type;

const newestFirst: FlagQuestion["sort"] = ["-", "changed"];

const isAutomatic = ({
  group,
  sort: [, column],
}: Pick<FlagQuestion, "group" | "sort">) =>
  group === "auto" && column === "auto";

/**
 * How the list is arranged. It starts in groups, the last change first. A search puts the best hit
 * first, and then the column is `auto`. A person who sorts or groups overrules both.
 */
export const arrangementOf = (
  question: Pick<FlagQuestion, "group" | "query" | "sort">
) => {
  const { group, query, sort } = question;
  const [, column] = sort;

  return isAutomatic(question) && isSearch(query)
    ? { isGrouped: false, sort }
    : {
        isGrouped: group === "state" || column === "auto",
        sort: column === "auto" ? newestFirst : sort,
      };
};
