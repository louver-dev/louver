import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Str from "effect/String";

import { isOnAndOff } from "./serving.ts";
import type { Flag } from "./serving.ts";

/** A flag, and the name of who looks after it. */
export interface Searchable {
  readonly flag: Flag;
  readonly maintainer: string;
}

const shortWord = 2;

const plain = Fn.flow(
  Str.toLowerCase,
  Str.normalize("NFD"),
  Str.replaceAll(/\p{Mark}/gu, ""),
  Str.replaceAll("ß", "ss"),
  Str.replaceAll(/[-_]/gu, " ")
);

const wordsOf = Fn.flow(
  plain,
  Str.split(/\s+/u),
  Arr.filter((word) => Str.isNonEmpty(word))
);

const isInsideWord = (text: string, at: number) =>
  /[\p{Letter}\p{Number}]$/u.test(Str.slice(0, at)(text));

const placesOf = (text: string, word: string) =>
  Arr.filter(
    Arr.range(0, text.length),
    (at) =>
      Str.startsWith(word, at)(text) &&
      (word.length > shortWord || !isInsideWord(text, at))
  );

const has = (texts: readonly string[], word: string) =>
  Arr.some(texts, (text) =>
    word.length > shortWord
      ? Str.includes(word)(text)
      : Arr.isArrayNonEmpty(placesOf(text, word))
  );

const begins = (texts: readonly string[], word: string) =>
  Arr.some(texts, (text) => Str.includes(` ${word}`)(` ${text}`));

const every = (
  words: readonly string[],
  test: (texts: readonly string[], word: string) => boolean,
  texts: readonly string[]
) => Arr.every(words, (word) => test(texts, word));

const variantsOf = (flag: Flag) =>
  isOnAndOff(flag) ? [] : Arr.map(flag.variants, ({ id }) => id);

/** Whether the text has a word to search for. */
export const isSearch = (query: string) => Arr.isArrayNonEmpty(wordsOf(query));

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
    const name = plain(flag.name);
    const title = [name, plain(flag.key)];

    const beside = Arr.map(
      [...flag.tags, ...variantsOf(flag), maintainer],
      (text) => plain(text)
    );

    const everything = [...title, ...beside, plain(flag.description)];

    return Arr.findFirstIndex(
      [
        () => Arr.contains(title, whole),
        () => Arr.some(title, Str.startsWith(whole)),
        () => every(words, begins, [name]),
        () => every(words, begins, title),
        () => every(words, has, title),
        () => every(words, has, [...title, ...beside]),
        () => every(words, has, everything),
      ],
      (isMatch) => isMatch()
    );
  };
};
