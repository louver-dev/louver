import { describe, expect, it } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { highlight, rankOf, reasonsOf } from "../../src/domain/search.ts";
import { flagOf } from "../setup/overview.ts";

const flagNamed = (
  name: string,
  details: Parameters<typeof flagOf>[1] = {}
) => ({
  flag: flagOf(1, { name: NameSchema.make(name), ...details }),
  maintainer: "Jonas Öztürk",
});

const checkout = flagNamed("New checkout", {
  description: DescriptionSchema.make("One page instead of four"),
  tags: ["Billing"],
});

const finds = (query: string) => Option.isSome(rankOf(query)(checkout));

const WordSchema = Schema.String.check(Schema.isPattern(/^[a-zäöü]{3,8}$/u));

const WordsSchema = Schema.Array(WordSchema).check(
  Schema.isMinLength(1),
  Schema.isMaxLength(5)
);

describe(rankOf, () => {
  it.effect.prop(
    "finds a flag by the words of its name, in any order and case, without accents",
    { words: WordsSchema },
    ({ words }) =>
      Effect.sync(() => {
        const query = Fn.pipe(
          Arr.reverse(words),
          Arr.join(" "),
          Str.toUpperCase,
          Str.normalize("NFD"),
          Str.replaceAll(/\p{Mark}/gu, "")
        );

        const rank = rankOf(query)(flagNamed(Arr.join(words, " ")));

        expect(Option.isSome(rank)).toBe(true);
      })
  );

  it.effect.prop(
    "never ranks another flag before the one with the exact name",
    { other: WordsSchema, words: WordsSchema },
    ({ other, words }) =>
      Effect.sync(() => {
        const name = Arr.join(words, " ");
        const rank = rankOf(name);
        const best = Option.getOrThrow(rank(flagNamed(name)));

        const next = Option.getOrElse(
          rank(flagNamed(Arr.join(other, " "))),
          () => Infinity
        );

        expect(next).toBeGreaterThanOrEqual(best);
      })
  );

  it("puts a better place before a worse one", () => {
    const names = [
      flagNamed("Cart"),
      flagNamed("Cart gifts"),
      flagNamed("New cart"),
      flagNamed("Shop", { tags: ["New cart"] }),
      flagNamed("Shop", { description: DescriptionSchema.make("The cart") }),
    ];

    const ranks = Arr.getSomes(Arr.map(names, rankOf("cart")));

    expect(ranks).toHaveLength(names.length);

    expect(Arr.dedupe(ranks)).toStrictEqual(ranks);

    expect(ranks).toStrictEqual(Arr.sortBy(Order.Number)(ranks));
  });

  it.each([
    { isHit: true, query: "ne ch" },
    { isHit: false, query: "ew" },
    { isHit: true, query: "eck" },
    { isHit: true, query: "ozturk bill" },
    { isHit: false, query: "checkout apple" },
    { isHit: false, query: "off" },
    { isHit: true, query: " " },
  ])("finds the flag with $query: $isHit", ({ isHit, query }) => {
    expect(finds(query)).toBe(isHit);
  });
});

describe(reasonsOf, () => {
  it("names each place outside of the name and the key once", () => {
    expect(reasonsOf(checkout, "new bill billing jonas four")).toStrictEqual([
      { kind: "tag", text: "Billing" },
      { kind: "maintainer", text: "Jonas Öztürk" },
      { kind: "description", text: "One page instead of four" },
    ]);
  });
});

describe(highlight, () => {
  it("marks the hits as they are written in the text", () => {
    expect(highlight("Größte Straße", "strasse gro")).toStrictEqual([
      { isHit: true, text: "Grö" },
      { isHit: false, text: "ßte " },
      { isHit: true, text: "Straße" },
    ]);
  });

  it.effect.prop(
    "marks the word that was searched, whatever stands around it",
    { after: Schema.String, before: Schema.String, word: WordSchema },
    ({ after, before, word }) =>
      Effect.sync(() => {
        const hits = Arr.filter(
          highlight(`${before} 🚩 ${word} ${after}`, word),
          ({ isHit }) => isHit
        );

        expect(Arr.map(hits, ({ text }) => text)).toContain(word);
      })
  );

  it.effect.prop(
    "keeps the text",
    { query: Schema.String, text: Schema.String },
    ({ query, text }) =>
      Effect.sync(() => {
        const parts = highlight(text, query);

        expect(
          Arr.join(
            Arr.map(parts, (part) => part.text),
            ""
          )
        ).toBe(text);
      })
  );
});
