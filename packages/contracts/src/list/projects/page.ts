import * as Arr from "effect/Array";
import * as Order from "effect/Order";

import type { ProjectId } from "#contracts/id.ts";
import { firstFound, onlyNames } from "#contracts/list/item-search.ts";
import { isSearch } from "#contracts/list/search.ts";
import type { ProjectSchema } from "#contracts/project/project.ts";

import type { ProjectsQuestionSchema } from "./answer.ts";

const textsOf = onlyNames(({ key, name }: typeof ProjectSchema.Type) => [
  name,
  key,
]);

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
  question: typeof ProjectsQuestionSchema.Type & { readonly rows: number }
) =>
  firstFound(
    isSearch(question.query)
      ? projects
      : chosenFirst(projects, question.first ?? []),
    question,
    textsOf
  );
