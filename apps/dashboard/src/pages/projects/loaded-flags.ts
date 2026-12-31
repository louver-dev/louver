import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { questionOf } from "#dashboard/domain/flag-question.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import { ListFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { pagedList } from "#dashboard/projects/queries/paged-list.ts";
import type { AppRoute } from "#dashboard/routes.ts";

/** Loads what a new version of the project can change. */
export const RefreshFlags = loadAgain(
  "flags/RefreshFlags",
  ListFlags,
  FindOptions
);

/** The list of flags that the address asks for. */
export const pagedFlags = pagedList({
  query: ListFlags,
  questionOf: ({ search }: ReturnType<typeof AppRoute.Flags>, place) =>
    questionOf(search, place),
});
