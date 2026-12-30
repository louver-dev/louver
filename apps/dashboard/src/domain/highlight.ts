import { placesOf, plain, wordsOf } from "@louver/contracts/flag/search";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as HashSet from "effect/HashSet";
import * as Str from "effect/String";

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

  const hits = HashSet.fromIterable(
    Arr.flatMap(words, (word) =>
      Arr.flatMap(placesOf(flat, word), (at) =>
        owners.slice(at, at + word.length)
      )
    )
  );

  return Fn.pipe(
    Arr.map(characters, (character, index) => ({
      isHit: HashSet.has(hits, index),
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
