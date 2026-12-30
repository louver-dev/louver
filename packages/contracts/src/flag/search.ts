import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";

/** The form in which a search compares texts: without upper case and accents, and with a space for each hyphen and underscore. */
export const plain = Fn.flow(
  Str.toLowerCase,
  Str.normalize("NFD"),
  Str.replaceAll(/\p{Mark}/gu, ""),
  Str.replaceAll("ß", "ss"),
  Str.replaceAll(/[-_]/gu, " ")
);

/** The words of a search, each in its `plain` form. */
export const wordsOf = Fn.flow(
  plain,
  Str.split(/\s+/u),
  Arr.filter((word) => Str.isNonEmpty(word))
);

const shortWord = 2;

const isInsideWord = (text: string, at: number) =>
  /[\p{Letter}\p{Number}]$/u.test(Str.slice(0, at)(text));

/** Where a word of a search is in a `plain` text. One of one or two letters only counts at the start of a word. */
export const placesOf = (text: string, word: string) =>
  Arr.filter(
    Arr.unfold(0, (from) =>
      Option.map(
        Str.indexOf(word)(Str.slice(from)(text)),
        (index) => [from + index, from + index + 1] as const
      )
    ),
    (at) => word.length > shortWord || !isInsideWord(text, at)
  );

/** Whether one of these `plain` texts has a word of a search. */
export const hasWord = (texts: readonly string[], word: string) =>
  Arr.some(texts, (text) =>
    word.length > shortWord
      ? Str.includes(word)(text)
      : Arr.isArrayNonEmpty(placesOf(text, word))
  );

/** Whether the text has a word to search for. */
export const isSearch = (query: string) => Arr.isArrayNonEmpty(wordsOf(query));

/** Whether a short text, such as an option of a filter, fits a search. */
export const isMatch = (text: string, query: string) =>
  Arr.every(wordsOf(query), (word) => hasWord([plain(text)], word));
