import * as Arr from "effect/Array";
import { describe, expect, it } from "vite-plus/test";

import { isMatch, wordsOf } from "#contracts/list/search.ts";

describe(wordsOf, () => {
  it("has a word once that a person repeats", () => {
    expect(wordsOf("New  checkout, new-Checkout, néw")).toStrictEqual([
      "new",
      "checkout,",
    ]);
  });

  it("has only the first ten different words", () => {
    const words = Arr.makeBy(11, (index) => `word${index}`);
    const query = Arr.join(["word0", ...words], " ");

    expect(wordsOf(query)).toStrictEqual(Arr.take(words, 10));
  });
});

describe(isMatch, () => {
  it.each([
    { isHit: true, text: "a b" },
    { isHit: true, text: "(b)" },
    { isHit: false, text: "ab" },
    { isHit: false, text: "1b" },
    { isHit: false, text: "𝒜b" },
  ])("finds the short word in $text: $isHit", ({ isHit, text }) => {
    expect(isMatch("b")(text)).toBe(isHit);
  });

  it("takes the signs of a word as they are", () => {
    const fits = isMatch("a.");

    expect([fits("a. b"), fits("ab")]).toStrictEqual([true, false]);
  });
});
