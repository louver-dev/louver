import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { highlight } from "#dashboard/domain/highlight.ts";

const WordSchema = Schema.String.check(Schema.isPattern(/^[a-zäöü]{3,8}$/u));

describe(highlight, () => {
  it("marks the hits as they are written in the text", () => {
    expect(highlight("Größte Straße", "strasse gro")).toStrictEqual([
      { isHit: true, text: "Grö" },
      { isHit: false, text: "ßte " },
      { isHit: true, text: "Straße" },
    ]);
  });

  it("marks a short word only where a word starts", () => {
    expect(highlight("ab b", "b")).toStrictEqual([
      { isHit: false, text: "ab " },
      { isHit: true, text: "b" },
    ]);
  });

  it("marks places that overlap", () => {
    expect(highlight("aaaa b", "aaa")).toStrictEqual([
      { isHit: true, text: "aaaa" },
      { isHit: false, text: " b" },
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
