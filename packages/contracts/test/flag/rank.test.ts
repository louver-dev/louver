import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { rankOf, reasonsOf } from "#contracts/flag/rank.ts";
import { DescriptionSchema, NameSchema } from "#contracts/text/text.ts";
import { flagOf } from "#test/setup/overview.ts";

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

const colours = [
  { id: "blue", value: "blue" },
  { id: "green", value: "green" },
] as const;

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

  it("puts the exact name first when it has more words than count", () => {
    const words = Arr.join(
      Arr.makeBy(10, (index) => `word${index}`),
      " "
    );

    const rank = rankOf(`${words} last`);

    const ranks = Arr.map(
      [`${words} last`, `${words} other`, "word0 last"],
      (name) => Option.getOrNull(rank(flagNamed(name)))
    );

    expect(ranks).toStrictEqual([0, 2, null]);
  });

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

  it("puts the name first that repeats a word like the search", () => {
    const names = [flagNamed("Beta beta"), flagNamed("Beta")];

    expect(Arr.map(names, rankOf("beta beta"))).toStrictEqual([
      Option.some(0),
      Option.some(2),
    ]);
  });

  it("counts the worst place of all words, in any order", () => {
    const ranks = Arr.map(
      ["checkout", "new billing", "billing new", "four new", "new four"],
      (query) => rankOf(query)(checkout)
    );

    expect(ranks).toStrictEqual(
      Arr.map([2, 5, 5, 6, 6], (rank) => Option.some(rank))
    );
  });

  it("puts the exact name first when the search has more spaces", () => {
    expect(rankOf(" new  checkout ")(checkout)).toStrictEqual(Option.some(0));
  });

  it("knows the exact name again with a hyphen between its words", () => {
    expect(rankOf("Team - Berlin")(flagNamed("Team - Berlin"))).toStrictEqual(
      Option.some(0)
    );
  });

  it("puts the maintainer before the description", () => {
    const names = [
      flagNamed("Shop"),
      {
        ...flagNamed("Shop", {
          description: DescriptionSchema.make("From Jonas"),
        }),
        maintainer: "Lena",
      },
    ];

    expect(Arr.map(names, rankOf("jonas"))).toStrictEqual([
      Option.some(5),
      Option.some(6),
    ]);
  });

  it("finds a flag by the new name of its maintainer, not by the old one", () => {
    const { flag } = checkout;
    const names = [checkout, { flag, maintainer: "Mira Klein" }];

    const hits = Arr.map(["jonas", "mira"], (query) =>
      Arr.map(names, (row) => Option.isSome(rankOf(query)(row)))
    );

    expect(hits).toStrictEqual([
      [true, false],
      [false, true],
    ]);
  });

  it("finds a flag by its variants, but not by the ones of on and off", () => {
    const names = [flagNamed("Shop", { variants: colours }), checkout];

    expect(Arr.map(names, rankOf("green"))).toStrictEqual([
      Option.some(5),
      Option.none(),
    ]);

    expect(rankOf("off")(checkout)).toStrictEqual(Option.none());
  });

  it("does not read two tags as one word", () => {
    const flag = flagNamed("Shop", { tags: ["check", "out"] });

    expect(rankOf("checkout")(flag)).toStrictEqual(Option.none());
  });

  it.each([
    { isHit: true, query: "ne ch" },
    { isHit: false, query: "ew" },
    { isHit: true, query: "eck" },
    { isHit: true, query: "ozturk bill" },
    { isHit: false, query: "checkout apple" },
    { isHit: true, query: " " },
  ])("finds the flag with $query: $isHit", ({ isHit, query }) => {
    expect(finds(query)).toBe(isHit);
  });
});

describe(reasonsOf, () => {
  it("names each place outside of the name and the key once", () => {
    expect(reasonsOf("new bill billing jonas four")(checkout)).toStrictEqual([
      { kind: "tag", text: "Billing" },
      { kind: "maintainer", text: "Jonas Öztürk" },
      { kind: "description", text: "One page instead of four" },
    ]);
  });

  it("names a variant, and the maintainer before the description", () => {
    const flag = flagNamed("Shop", {
      description: DescriptionSchema.make("Green, from Jonas"),
      variants: colours,
    });

    expect(reasonsOf("green jonas")(flag)).toStrictEqual([
      { kind: "variant", text: "green" },
      { kind: "maintainer", text: "Jonas Öztürk" },
    ]);
  });
});
