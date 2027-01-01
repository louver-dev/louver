import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Order from "effect/Order";

import { phraseRankOf } from "./phrase.ts";
import { findersOf, isSearch, plain } from "./search.ts";

/**
 * Searches things that have names. `textsOf` gives the texts of an item in their `plain` form: its
 * `names`, and `all` texts that can have a word of the search. `fits` finds out whether an item has all
 * words. `bestFirst` puts the item with exactly this name first, and then the ones with a name that
 * starts with the search. Otherwise it keeps their order.
 */
export const itemSearch = <Item>(
  query: string,
  textsOf: (item: Item) => {
    readonly all: readonly string[];
    readonly names: readonly string[];
  }
) => {
  const finders = findersOf(query);
  const rankOf = phraseRankOf(query);

  return {
    bestFirst: (items: readonly Item[]) => {
      if (!isSearch(query)) {
        return items;
      }

      const ranked = Arr.map(items, (item) => ({
        item,
        rank: rankOf(textsOf(item).names),
      }));

      return Arr.map(
        Arr.sortWith(ranked, ({ rank }) => rank, Order.Number),
        ({ item }) => item
      );
    },
    fits: (item: Item) =>
      Arr.every(finders, ({ isIn }) =>
        Arr.some(textsOf(item).all, (text) => isIn(text))
      ),
  };
};

/** The texts for `itemSearch` of items that have nothing but names. It works them out once for each item. */
export const onlyNames = <Item extends object>(
  namesOf: (item: Item) => readonly string[]
) =>
  Fn.memoize((item: Item) => {
    const names = Arr.map(namesOf(item), (name) => plain(name));

    return { all: names, names };
  });

/** The first `rows` of the items that fit a search, with how many fit and how many there are. They keep their order, except that the best ones come first, as in `itemSearch`. */
export const firstFound = <Item>(
  items: readonly Item[],
  { query, rows }: { readonly query: string; readonly rows: number },
  textsOf: Parameters<typeof itemSearch<Item>>[1]
) => {
  const { bestFirst, fits } = itemSearch(query, textsOf);
  const found = Arr.filter(items, (item) => fits(item));

  return {
    count: found.length,
    rows: Arr.take(bestFirst(found), rows),
    total: items.length,
  };
};
