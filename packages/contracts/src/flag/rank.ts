import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Str from "effect/String";

import { hasWord, plain, wordsOf } from "./search.ts";
import type { Flag } from "./serving.ts";
import { isOnAndOff } from "./variants.ts";

/** A flag, and the name of who looks after it. */
export interface Searchable {
  readonly flag: Flag;
  readonly maintainer: string;
}

const begins = (texts: readonly string[], word: string) =>
  Arr.some(texts, (text) => Str.includes(` ${word}`)(` ${text}`));

const every = (
  words: readonly string[],
  test: (texts: readonly string[], word: string) => boolean,
  texts: readonly string[]
) => Arr.every(words, (word) => test(texts, word));

const variantsOf = (flag: Flag) =>
  isOnAndOff(flag) ? [] : Arr.map(flag.variants, ({ id }) => id);

const plainTextsOf = Fn.memoize((flag: Flag) => {
  const name = plain(flag.name);

  return {
    name,
    beside: Arr.map([...flag.tags, ...variantsOf(flag)], (text) => plain(text)),
    description: plain(flag.description),
    title: [name, plain(flag.key)],
  };
});

/**
 * How well a flag fits a search, 0 for the best. Every word has to be somewhere in the flag, in any
 * order. A word of one or two letters only counts at the start of a word.
 *
 * The exact name or key comes first, then its start, then other places in the name and the key,
 * then tags, variants and the maintainer, and the description comes last.
 */
export const rankOf = (query: string) => {
  const words = wordsOf(query);
  const whole = Arr.join(words, " ");

  return ({ flag, maintainer }: Searchable) => {
    const { beside, description, name, title } = plainTextsOf(flag);
    const near = [...title, ...beside, plain(maintainer)];

    return Arr.findFirstIndex(
      [
        () => Arr.contains(title, whole),
        () => Arr.some(title, Str.startsWith(whole)),
        () => every(words, begins, [name]),
        () => every(words, begins, title),
        () => every(words, hasWord, title),
        () => every(words, hasWord, near),
        () => every(words, hasWord, [...near, description]),
      ],
      (isMatch) => isMatch()
    );
  };
};

/** Where the words of a search are that are neither in the name nor in the key of the flag. */
export const reasonsOf = ({ flag, maintainer }: Searchable, query: string) => {
  const { title } = plainTextsOf(flag);

  const places = [
    ...Arr.map(flag.tags, (text) => ({ kind: "tag" as const, text })),
    ...Arr.map(variantsOf(flag), (text) => ({
      kind: "variant" as const,
      text,
    })),
    { kind: "maintainer" as const, text: maintainer },
    { kind: "description" as const, text: flag.description },
  ];

  return Arr.dedupeWith(
    Arr.getSomes(
      Arr.map(
        Arr.filter(wordsOf(query), (word) => !hasWord(title, word)),
        (word) =>
          Arr.findFirst(places, ({ text }) => hasWord([plain(text)], word))
      )
    ),
    (one, other) => one.kind === other.kind
  );
};
