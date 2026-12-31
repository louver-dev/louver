import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { findersOf, plain } from "#contracts/list/search.ts";

import type { Flag } from "./serving.ts";
import { isOnAndOff } from "./variants.ts";

/** A flag, and the name of who looks after it. */
export interface Searchable {
  readonly flag: Flag;
  readonly maintainer: string;
}

/** A text in its `plain` form, with one space between its words. */
export const phraseOf = Fn.flow(plain, Str.trim, Str.replaceAll(/\s+/gu, " "));

const begins = (text: string, word: string) =>
  Str.startsWith(word)(text) || Str.includes(` ${word}`)(text);

const variantsOf = (flag: Flag) =>
  isOnAndOff(flag) ? [] : Arr.map(flag.variants, ({ id }) => id);

const plainPlace = <Kind extends string>(kind: Kind, text: string) => ({
  kind,
  text,
  plainText: plain(text),
});

const placesIn = Fn.memoize((flag: Flag) => ({
  beside: [
    ...Arr.map(flag.tags, (tag) => plainPlace("tag", tag)),
    ...Arr.map(variantsOf(flag), (id) => plainPlace("variant", id)),
  ],
  description: plainPlace("description", flag.description),
  title: [plain(flag.name), plain(flag.key)] as const,
}));

const personIn = Fn.memoize(({ maintainer }: Searchable) =>
  plainPlace("maintainer", maintainer)
);

const wordRank = (
  row: Searchable,
  { isIn, word }: ReturnType<typeof findersOf>[number]
) => {
  const { beside, description, title } = placesIn(row.flag);
  const [name, key] = title;

  return Arr.findFirstIndex(
    [
      () => begins(name, word),
      () => begins(key, word),
      () => isIn(name) || isIn(key),
      () =>
        Arr.some(beside, ({ plainText }) => isIn(plainText)) ||
        isIn(personIn(row).plainText),
      () => isIn(description.plainText),
    ],
    (isMatch) => isMatch()
  );
};

const firstWordRank = 2;

const worstRank = (
  row: Searchable,
  finders: readonly Parameters<typeof wordRank>[1][]
) =>
  Arr.reduce(finders, Option.some(0), (rank, finder) =>
    Option.flatMap(rank, (worst) =>
      Option.map(wordRank(row, finder), (own) => Math.max(worst, own))
    )
  );

/**
 * How well a flag fits a search, 0 for the best. Every word has to be somewhere in the flag, in any
 * order. A word of one or two letters only counts at the start of a word.
 *
 * The exact name or key comes first, then its start, then other places in the name and the key,
 * then tags, variants and the maintainer, and the description comes last.
 */
export const rankOf = (query: string) => {
  const phrase = phraseOf(query);
  const finders = findersOf(query);

  return (row: Searchable) => {
    const { title } = placesIn(row.flag);

    if (Arr.contains(title, phrase)) {
      return Option.some(0);
    }

    if (Arr.some(title, Str.startsWith(phrase))) {
      return Option.some(1);
    }

    return Option.map(worstRank(row, finders), (rank) => rank + firstWordRank);
  };
};

/** Finds where the words of a search are that are neither in the name nor in the key of a flag. */
export const reasonsOf = (query: string) => {
  const finders = findersOf(query);

  return (row: Searchable) => {
    const { beside, description, title } = placesIn(row.flag);
    const [name, key] = title;

    return Fn.pipe(
      finders,
      Arr.filter(({ isIn }) => !isIn(name) && !isIn(key)),
      Arr.map(({ isIn }) =>
        Arr.findFirst([...beside, personIn(row), description], (place) =>
          isIn(place.plainText)
        )
      ),
      Arr.getSomes,
      Arr.dedupeWith((one, other) => one.kind === other.kind),
      Arr.map(Struct.pick(["kind", "text"]))
    );
  };
};
