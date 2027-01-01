import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Order from "effect/Order";

import type { ProjectId } from "#contracts/id.ts";
import { itemSearch } from "#contracts/list/item-search.ts";
import { isSearch, plain } from "#contracts/list/search.ts";
import type { ProjectSchema } from "#contracts/project/project.ts";

import type { ProjectsQuestionSchema } from "./answer.ts";

const plainTextsOf = Fn.memoize(({ key, name }: typeof ProjectSchema.Type) => {
  const names = [plain(name), plain(key)];

  return { all: names, names };
});

type Project = typeof ProjectSchema.Type;

const chosenFirst = (
  projects: readonly Project[],
  first: readonly ProjectId[]
) => {
  const wanted = new Set(first);

  return Arr.sortWith(projects, ({ id }) => !wanted.has(id), Order.Boolean);
};

/**
 * The first `rows` of the `projects` that fit a search, in the order that they have. The search looks
 * at the name and the key. The project with exactly this name or key comes first, and then the ones
 * whose name or key starts with it. Without a search, the projects in `first` come before the others.
 */
export const projectsPageOf = (
  projects: readonly (typeof ProjectSchema.Type)[],
  {
    first = [],
    query,
    rows,
  }: typeof ProjectsQuestionSchema.Type & { readonly rows: number }
) => {
  const { bestFirst, fits } = itemSearch(query, plainTextsOf);

  const found = isSearch(query)
    ? bestFirst(Arr.filter(projects, (project) => fits(project)))
    : chosenFirst(projects, first);

  return {
    count: found.length,
    rows: Arr.take(found, rows),
    total: projects.length,
  };
};
