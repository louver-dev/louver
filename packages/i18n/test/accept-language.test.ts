import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { acceptedLanguages } from "../src/accept-language.ts";

describe(acceptedLanguages, () => {
  it.for([
    { header: "de-DE,de;q=0.9,en;q=0.8", languages: ["de", "de", "en"] },
    { header: "en;q=0.4, fr ; q=0.8", languages: ["fr", "en"] },
    { header: "de;q=0, en", languages: ["en"] },
    { header: "*, ;;, en;q=x", languages: [] },
    { header: "", languages: [] },
  ])("reads $header", ({ header, languages }) => {
    expect(acceptedLanguages(header)).toStrictEqual(languages);
  });

  it.effect.prop(
    "puts a language never before one that the header wants more",
    {
      ranges: Schema.Array(
        Schema.Struct({
          language: Schema.Literals(["de", "en", "fr", "pt"]),
          region: Schema.Literals(["", "-AT", "-Latn-RS"]),
          weight: Schema.Int.check(
            Schema.isBetween({ maximum: 10, minimum: 1 })
          ),
        })
      ),
    },
    ({ ranges }) =>
      Effect.sync(() => {
        const header = Arr.join(
          Arr.map(
            ranges,
            ({ language, region, weight }) =>
              `${language}${region};q=${weight / 10}`
          ),
          ","
        );

        const byWeight = Arr.flatMap(Arr.reverse(Arr.range(1, 10)), (weight) =>
          Arr.filter(ranges, (range) => range.weight === weight)
        );

        expect(acceptedLanguages(header)).toStrictEqual(
          Arr.map(byWeight, ({ language }) => language)
        );
      })
  );

  it.effect.prop(
    "reads any header without an error",
    { header: Schema.String },
    ({ header }) =>
      Effect.sync(() => {
        expect(
          Arr.every(acceptedLanguages(header), (name) =>
            /^[a-z]{1,8}$/u.test(name)
          )
        ).toBe(true);
      })
  );
});
