import { mostRows } from "@louver/contracts/flag/list/answer";
import { queryOf } from "@louver/contracts/flag/list/question";
import type { FlagQuestion } from "@louver/contracts/flag/list/question";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";

import { withoutFilters } from "./filters.ts";
import type { ListSearch } from "./list-search.ts";

/** What the page has to ask the server for the address of the flag list. */
export const questionOf = (
  search: ListSearch,
  at: Pick<FlagQuestion, "environmentId" | "language" | "projectId">
) =>
  ({
    ...at,
    ...Struct.pick(search, ["group", "maintainer", "sort", "state", "tag"]),
    query: queryOf(search.query),
  }) satisfies FlagQuestion;

/** What the page has to ask the server when a person looks for an option of a `filter`. */
export const optionsQuestion = <Filter extends string>(
  { filter, text }: { readonly filter: Filter; readonly text: string },
  ...at: Parameters<typeof questionOf>
) => ({ ...questionOf(...at), filter, text: queryOf(text) });

const everyFlag: ListSearch = {
  ...withoutFilters,
  group: "auto",
  query: "",
  sort: ["", "auto"],
};

/** What the page has to ask the server for the tags of a project that have a `text` in them. */
export const tagsQuestion = (
  text: string,
  at: Parameters<typeof questionOf>[1]
) => optionsQuestion({ text, filter: "tag" }, everyFlag, at);

/**
 * The environment whose flags are on the page, and the search for the links to them. That is not
 * always the environment of the address: until the flags of another one are there, the old ones stay.
 */
export const shownPlace = (
  { environmentId }: Pick<FlagQuestion, "environmentId">,
  {
    environment,
    environments,
    search,
  }: {
    readonly environment: typeof EnvironmentSchema.Type;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly search: ListSearch;
  }
) =>
  Arr.findFirst(
    environments,
    ({ id }) => id === environmentId && id !== environment.id
  ).pipe(
    Option.match({
      onNone: () => ({ environment, search }),
      onSome: (shown) => ({
        environment: shown,
        search: { ...search, env: shown.key },
      }),
    })
  );

/** How many rows of a list a page asks for at first. */
export const firstRows = 50;

const growth = 2;

/** How many rows a page asks for when these are not enough. Each answer has all rows from the start, so the page asks for twice as many: then the way to the end of a long list takes few answers. */
export const moreRows = (shown: number) => Math.min(shown * growth, mostRows);
