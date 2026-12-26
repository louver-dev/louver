import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import { de } from "../../src/texts/de.ts";
import { en } from "../../src/texts/en.ts";

interface Text {
  readonly key: string;
  readonly value: string;
}

interface Texts {
  readonly [key: string]: string | Texts;
}

const textsOf = (texts: Texts, path = ""): readonly Text[] =>
  Arr.flatMap(Record.toEntries(texts), ([key, value]) =>
    Predicate.isString(value)
      ? [{ key: `${path}${key}`, value }]
      : textsOf(value, `${path}${key}.`)
  );

const placeholdersOf = (text: string) =>
  Fn.pipe(
    text,
    Str.matchAll(/\{\{\w+\}\}|<\/?\w+\/?>/gu),
    Arr.fromIterable,
    Arr.map(([placeholder]) => [placeholder, true] as const),
    Record.fromEntries
  );

const placeholders = (texts: Texts) =>
  Record.fromIterableWith(textsOf(texts), ({ key, value }) => [
    key,
    placeholdersOf(value),
  ]);

type Files = Readonly<Record<string, Readonly<Record<string, Texts>>>>;

const byArea = (files: Files) =>
  Record.mapEntries(files, (file, path) => [
    Str.replace(/(?:de|en)\.ts$/u, "")(path),
    placeholders(file),
  ]);

const withoutLanguage = Str.replace(/(?:De|En)\./u, ".");

describe("the German texts", () => {
  it("have the values and elements of the English ones", () => {
    assert.deepStrictEqual(placeholders(de), placeholders(en));
  });

  it("have the values and elements of the English ones in each area", () => {
    const [german, english] = Arr.map(
      [
        import.meta.glob<Files[string]>("../../src/texts/areas/*/de.ts", {
          eager: true,
        }),
        import.meta.glob<Files[string]>("../../src/texts/areas/*/en.ts", {
          eager: true,
        }),
      ],
      (files) => Record.map(byArea(files), Record.mapKeys(withoutLanguage))
    );

    assert.isNotEmpty(german);

    assert.deepStrictEqual(german, english);
  });
});
