import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

import { itemSearch } from "#contracts/list/item-search.ts";
import { plain } from "#contracts/list/search.ts";
import type { ProjectSchema } from "#contracts/project/project.ts";

import type { ProjectsQuestionSchema } from "./answer.ts";

const plainTextsOf = Fn.memoize(({ key, name }: typeof ProjectSchema.Type) => {
  const names = [plain(name), plain(key)];

  return { all: names, names };
});

/**
 * The first `rows` of the `projects` that fit a search, in the order that they have. The search looks
 * at the name and the key. The project with exactly this name or key comes first, and then the ones
 * whose name or key starts with it.
 */
export const projectsPageOf = (
  projects: readonly (typeof ProjectSchema.Type)[],
  {
    query,
    rows,
  }: typeof ProjectsQuestionSchema.Type & { readonly rows: number }
) => {
  const { bestFirst, fits } = itemSearch(query, plainTextsOf);
  const found = Arr.filter(projects, (project) => fits(project));

  return {
    count: found.length,
    rows: Arr.take(bestFirst(found), rows),
    total: projects.length,
  };
};
