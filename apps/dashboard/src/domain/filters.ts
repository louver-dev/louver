import { filterValuesOf } from "@louver/contracts/flag/list/filter-values";
import { FilterNameSchema } from "@louver/contracts/flag/list/question";
import { FlagStateSchema } from "@louver/contracts/flag/serving";
import * as Arr from "effect/Array";

import type { ListSearch } from "./list-search.ts";

export type FilterName = typeof FilterNameSchema.Type;

/** What to change in the address to see all flags again. */
export const withoutFilters = {
  maintainer: [],
  state: [],
  tag: [],
} satisfies Pick<ListSearch, FilterName>;

/** Whether a filter leaves flags out. */
export const isFiltered = (search: Pick<ListSearch, FilterName>) =>
  Arr.some(FilterNameSchema.literals, (filter) =>
    Arr.isArrayNonEmpty([...search[filter]])
  );

const toggle = (values: readonly string[], value: string) =>
  Arr.contains(values, value)
    ? Arr.filter(values, (other) => other !== value)
    : [...values, value];

/** Picks a value of a filter, or takes it back. A filter with as many values as the server takes gets no other one. */
export const toggled = (
  search: ListSearch,
  filter: FilterName,
  value: string
) => {
  const next: ListSearch =
    filter === "state"
      ? {
          ...search,
          state: Arr.filter(
            FlagStateSchema.literals,
            (state) => (state === value) !== Arr.contains(search.state, state)
          ),
        }
      : { ...search, [filter]: filterValuesOf(toggle(search[filter], value)) };

  return next;
};
