import { FilterNameSchema } from "@louver/contracts/flag/list/question";
import { FlagStateSchema } from "@louver/contracts/flag/serving";
import { isSearch } from "@louver/contracts/list/search";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import type { Facet } from "#dashboard/components/filters/filter-bar.ts";
import type { FilterName } from "#dashboard/domain/filters.ts";
import type { ListSearch } from "#dashboard/domain/list-search.ts";
import {
  hasMoreOptions,
  missingIn,
  pageOptions,
} from "#dashboard/flags/queries/search-options.ts";
import type { LongFilter } from "#dashboard/flags/queries/search-options.ts";
import type { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import type { ShownFlagsSchema } from "#dashboard/projects/queries/flags/list-flags.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { StateIcon } from "./state-icon.ts";

/** The filters of the list with the texts and the signs of their options, for a menu or a form. */
export const facetsOf = <M>(
  html: Html.H<M>,
  options: {
    /** What the server found when the person looked for an option. */
    readonly found: Readonly<
      Record<LongFilter, Query.Result<typeof FindOptions>>
    >;
    readonly i18n: Translator;
    /** What the person looks for in each filter. */
    readonly looks: Readonly<Record<string, string>>;
    readonly page: typeof ShownFlagsSchema.Type;
    readonly search: ListSearch;
  }
) => {
  const { found, i18n, looks, page, search } = options;

  const labelIn = (filter: FilterName) => (value: string, label: string) =>
    filter === "maintainer" && value === ""
      ? i18n.text("flags.filter.nobody")
      : label;

  const restNote = (filter: LongFilter, count: number) =>
    i18n.text(
      isSearch(looks[filter] ?? "")
        ? "flags.filter.moreLetters"
        : "flags.filter.more",
      { count }
    );

  const longFacet = (filter: LongFilter) => {
    const known = pageOptions(page, filter);

    const { options: shown, ...rest } = AsyncResult.value(found[filter]).pipe(
      Option.getOrElse(() => known)
    );

    const missing = missingIn({ options: shown, ...rest });

    const noneFits = found[filter].waiting
      ? "unavailable.loading"
      : "flags.filter.none";

    const labels = Arr.map(
      Arr.dedupeWith(
        [...known.options, ...shown],
        (one, other) => one.value === other.value
      ),
      ({ label, value }) => ({ label: labelIn(filter)(value, label), value })
    );

    return {
      items: Arr.map(shown, ({ count, label, value }) => ({
        count: i18n.number(count),
        isEmpty: count === 0,
        isPicked: Arr.contains(search[filter], value),
        label: labelIn(filter)(value, label),
        value,
      })),
      more: hasMoreOptions(page, filter)
        ? {
            none: i18n.text(
              AsyncResult.isFailure(found[filter])
                ? "connection.cannotSearch"
                : noneFits
            ),
            note: missing > 0 ? restNote(filter, missing) : undefined,
          }
        : undefined,
      picked: Arr.flatMap(labels, ({ label, value }) =>
        Arr.contains(search[filter], value) ? [label] : []
      ),
    };
  };

  const stateFacet = () => {
    const items = Arr.map(FlagStateSchema.literals, (state) => ({
      count: i18n.number(page.states[state]),
      isEmpty: page.states[state] === 0,
      isPicked: Arr.contains(search.state, state),
      label: i18n.text(`flags.state.${state}`),
      sign: StateIcon(html, state),
      value: state,
    }));

    return {
      items,
      picked: Arr.flatMap(items, ({ isPicked, label }) =>
        isPicked ? [label] : []
      ),
    };
  };

  const facets = {
    maintainer: () => longFacet("maintainer"),
    state: stateFacet,
    tag: () => longFacet("tag"),
  };

  return Arr.map(FilterNameSchema.literals, (filter) => {
    const facet: Omit<
      Facet<FilterName, ReturnType<typeof StateIcon<M>>>,
      "filter" | "name"
    > = facets[filter]();

    return {
      ...facet,
      filter,
      name: i18n.text(
        filter === "state" ? "flags.filter.state" : `flags.column.${filter}`
      ),
    };
  });
};
