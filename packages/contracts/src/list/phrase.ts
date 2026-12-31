import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Str from "effect/String";

import { plain } from "./search.ts";

/** A text in its `plain` form, with one space between its words. */
export const phraseOf = Fn.flow(plain, Str.trim, Str.replaceAll(/\s+/gu, " "));

/** The rank of everything whose name does not start with the search. */
export const otherRank = 2;

/** How well a whole search fits the names of something in their `plain` form, also if there are more spaces in the search: 0 if it is one of them, 1 if one of them starts with it, and else `otherRank`. */
export const phraseRankOf = (query: string) => {
  const wanted = Arr.dedupe([phraseOf(query), plain(Str.trim(query))]);

  return (names: readonly string[]) => {
    if (Arr.some(names, (name) => Arr.contains(wanted, name))) {
      return 0;
    }

    return Arr.some(names, (name) =>
      Arr.some(wanted, (text) => Str.startsWith(text)(name))
    )
      ? 1
      : otherRank;
  };
};
