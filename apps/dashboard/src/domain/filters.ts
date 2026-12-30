import { FlagStateSchema } from "@louver/contracts/flag/serving";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

import type { ListSearch } from "./list-search.ts";

/** The filters of the flag list, in their order on the page. */
export const FilterNameSchema = Schema.Literals(["state", "tag", "maintainer"]);

export type FilterName = typeof FilterNameSchema.Type;

/** What to change in the address to see all flags again. */
export const withoutFilters = {
  maintainer: [],
  state: [],
  tag: [],
} satisfies Pick<ListSearch, FilterName>;

/** Whether a filter leaves flags out. */
export const isFiltered = (search: ListSearch) =>
  Arr.some(FilterNameSchema.literals, (filter) =>
    Arr.isArrayNonEmpty([...search[filter]])
  );

const toggle = (values: readonly string[], value: string) =>
  Arr.contains(values, value)
    ? Arr.filter(values, (other) => other !== value)
    : [...values, value];

/** Picks a value of a filter, or takes it back. */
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
      : { ...search, [filter]: toggle(search[filter], value) };

  return next;
};
