import type { EnvironmentSchema } from "@louver/contracts/project/environment";

import type { FilterMenusSchema } from "#dashboard/components/filters/filter-menus.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { optionsQuestion } from "#dashboard/domain/flag-question.ts";
import type { ListSearch } from "#dashboard/domain/list-search.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import type { ShownFlagsSchema } from "#dashboard/projects/queries/flags/list-flags.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** A filter of the list whose options can be too many for one answer. */
export type LongFilter = "maintainer" | "tag";

/** The options of a `filter` that come with the page of the list. */
export const pageOptions = (
  { maintainers, tags }: typeof ShownFlagsSchema.Type,
  filter: LongFilter
) => (filter === "tag" ? tags : maintainers);

/** How many options are missing in an answer. */
export const missingIn = ({
  options,
  total,
}: (typeof ShownFlagsSchema.Type)["tags"]) => total - options.length;

/** Whether the page of the list has only some options of a filter. */
export const hasMoreOptions = (...at: Parameters<typeof pageOptions>) =>
  missingIn(pageOptions(...at)) > 0;

/** Searches again for the options of the filters. */
export const RefreshOptions = loadAgain("flags/RefreshOptions", FindOptions);

/** The query for the options of a `filter`, while a person looks for one that the page of the list does not have. */
export const optionsQuery = (filter: LongFilter) => ({
  args: ({
    model: { looks },
    props: { environment, page, route },
    reads: { i18n },
  }: {
    readonly model: Pick<typeof FilterMenusSchema.Type, "looks">;
    readonly props: {
      readonly environment: typeof EnvironmentSchema.Type;
      readonly page?: typeof ShownFlagsSchema.Type | undefined;
      readonly route: { readonly search: ListSearch };
    };
    readonly reads: { readonly i18n: Translator };
  }) => {
    const { [filter]: text } = looks;

    return text === undefined ||
      page === undefined ||
      !hasMoreOptions(page, filter)
      ? undefined
      : optionsQuestion({ filter, text }, route.search, {
          environmentId: environment.id,
          language: i18n.language,
          projectId: environment.projectId,
        });
  },
  query: FindOptions,
  restore: false as const,
});
