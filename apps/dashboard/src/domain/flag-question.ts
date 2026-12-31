import type { FlagQuestion } from "@louver/contracts/flag/list/question";
import { queryOf } from "@louver/contracts/list/question";
import type { ListQuestionSchema } from "@louver/contracts/list/question";
import * as Struct from "effect/Struct";

import { withoutFilters } from "./filters.ts";
import type { ListSearch } from "./list-search.ts";

/** What the page has to ask the server for the address of the flag list. `question` is what every list asks. */
export const questionOf = (
  search: ListSearch,
  question: typeof ListQuestionSchema.Type
) =>
  ({
    ...question,
    ...Struct.pick(search, ["group", "maintainer", "sort", "state", "tag"]),
  }) satisfies FlagQuestion;

/** What the page has to ask the server when a person looks for an option of a `filter`. */
export const optionsQuestion = <Filter extends string>(
  { filter, text }: { readonly filter: Filter; readonly text: string },
  search: ListSearch,
  at: Omit<typeof ListQuestionSchema.Type, "query">
) => ({
  ...questionOf(search, { ...at, query: queryOf(search.query) }),
  filter,
  text: queryOf(text),
});

const everyFlag: ListSearch = {
  ...withoutFilters,
  group: "auto",
  query: "",
  sort: ["", "auto"],
};

/** What the page has to ask the server for the tags of a project that have a `text` in them. */
export const tagsQuestion = (
  text: string,
  at: Parameters<typeof optionsQuestion>[2]
) => optionsQuestion({ text, filter: "tag" }, everyFlag, at);
