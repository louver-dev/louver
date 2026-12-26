import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import type { Flag } from "./serving.ts";
import { isOnAndOff } from "./variants.ts";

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
    Arr.unfold(0, (from) =>
      Option.map(
        Str.indexOf(word)(Str.slice(from)(text)),
        (index) => [from + index, from + index + 1] as const
      )
    ),
    (at) => word.length > shortWord || !isInsideWord(text, at)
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

const plainTextsOf = Fn.memoize((flag: Flag) => {
  const name = plain(flag.name);

  return {
    name,
    beside: Arr.map([...flag.tags, ...variantsOf(flag)], (text) => plain(text)),
    description: plain(flag.description),
    title: [name, plain(flag.key)],
  };
});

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
    const { beside, description, name, title } = plainTextsOf(flag);
    const near = [...title, ...beside, plain(maintainer)];

    return Arr.findFirstIndex(
      [
        () => Arr.contains(title, whole),
        () => Arr.some(title, Str.startsWith(whole)),
        () => every(words, begins, [name]),
        () => every(words, begins, title),
        () => every(words, has, title),
        () => every(words, has, near),
        () => every(words, has, [...near, description]),
      ],
      (isMatch) => isMatch()
    );
  };
};

/** Whether a short text, such as an option of a filter, fits a search. */
export const isMatch = (text: string, query: string) =>
  every(wordsOf(query), has, [plain(text)]);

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
        Arr.filter(wordsOf(query), (word) => !has(title, word)),
        (word) => Arr.findFirst(places, ({ text }) => has([plain(text)], word))
      )
    ),
    (one, other) => one.kind === other.kind
  );
};

/** Splits a text into the parts that a search found and the others, also where accents are typed in another way. */
export const highlight = (text: string, query: string) => {
  const words = wordsOf(query);
  const whole = plain(text);

  if (!Arr.some(words, (word) => Str.includes(word)(whole))) {
    return [{ isHit: false, text }];
  }

  const characters = Arr.fromIterable(text);

  const plainCharacters = Arr.map(characters, (character) => plain(character));
  const flat = Arr.join(plainCharacters, "");

  const owners = Arr.flatMap(plainCharacters, ({ length }, index) =>
    Array.from({ length }, () => index)
  );

  const hits = new Set(
    Arr.flatMap(words, (word) =>
      Arr.flatMap(placesOf(flat, word), (at) =>
        owners.slice(at, at + word.length)
      )
    )
  );

  return Fn.pipe(
    Arr.map(characters, (character, index) => ({
      isHit: hits.has(index),
      text: character,
    })),
    Arr.chop((rest) => {
      const [first] = rest;

      const [same, others] = Arr.span(
        rest,
        ({ isHit }) => isHit === first.isHit
      );

      return [
        {
          isHit: first.isHit,
          text: Arr.join(
            Arr.map(same, (part) => part.text),
            ""
          ),
        },
        others,
      ];
    })
  );
};
