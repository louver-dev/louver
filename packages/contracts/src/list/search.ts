import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Regex from "effect/RegExp";
import * as Str from "effect/String";

/** The form in which a search compares texts: without upper case and accents, and with a space for each hyphen and underscore. */
export const plain = Fn.flow(
  Str.toLowerCase,
  Str.normalize("NFD"),
  Str.replaceAll(/\p{Mark}/gu, ""),
  Str.replaceAll("ß", "ss"),
  Str.replaceAll(/[-_]/gu, " ")
);

const maxWords = 10;

/** The words of a search in their `plain` form, each of them once. Only the first ten count, because a search looks for each word in every text. */
export const wordsOf = Fn.flow(
  plain,
  Str.split(/\s+/u),
  Arr.filter((word) => Str.isNonEmpty(word)),
  Arr.dedupe,
  Arr.take(maxWords)
);

const shortWord = 2;

const patternOf = (word: string) => {
  const exact = Regex.escape(word);

  return word.length > shortWord
    ? exact
    : `${exact}(?<![\\p{Letter}\\p{Number}]${exact})`;
};

const finderOf = (word: string) => {
  if (word.length > shortWord) {
    return Str.includes(word);
  }

  const pattern = new RegExp(patternOf(word), "u");

  return (text: string) => pattern.test(text);
};

/** The words of a search. `isIn` finds out whether a `plain` text has the word. One of one or two letters only counts at the start of a word. */
export const findersOf = (query: string) =>
  Arr.map(wordsOf(query), (word) => ({ isIn: finderOf(word), word }));

/** Where the words of a search are in a `plain` text, each with the place after its end. They can overlap. */
export const placesOf = (text: string, query: string) =>
  Arr.flatMap(wordsOf(query), (word) =>
    Arr.map(
      Arr.fromIterable(
        Str.matchAll(new RegExp(`(?=${patternOf(word)})`, "gu"))(text)
      ),
      ({ index = 0 }) => [index, index + word.length] as const
    )
  );

/** Whether the text has a word to search for. */
export const isSearch = (query: string) => Arr.isArrayNonEmpty(wordsOf(query));

/** Finds out whether short texts, such as the options of a filter, fit a search. */
export const isMatch = (query: string) => {
  const finders = findersOf(query);

  return (text: string) => {
    const plainText = plain(text);

    return Arr.every(finders, ({ isIn }) => isIn(plainText));
  };
};
