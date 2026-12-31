import * as Arr from "effect/Array";
import * as Order from "effect/Order";

import { phraseRankOf } from "./phrase.ts";
import { findersOf, isSearch } from "./search.ts";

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
