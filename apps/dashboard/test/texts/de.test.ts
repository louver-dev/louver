import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import { assistantsTextsDe } from "../../src/texts/areas/assistants/de.ts";
import { assistantsTextsEn } from "../../src/texts/areas/assistants/en.ts";
import { auditLogTextsDe } from "../../src/texts/areas/audit-log/de.ts";
import { auditLogTextsEn } from "../../src/texts/areas/audit-log/en.ts";
import { consentTextsDe } from "../../src/texts/areas/consent/de.ts";
import { consentTextsEn } from "../../src/texts/areas/consent/en.ts";
import { segmentsTextsDe } from "../../src/texts/areas/segments/de.ts";
import { segmentsTextsEn } from "../../src/texts/areas/segments/en.ts";
import { settingsTextsDe } from "../../src/texts/areas/settings/de.ts";
import { settingsTextsEn } from "../../src/texts/areas/settings/en.ts";
import { usersTextsDe } from "../../src/texts/areas/users/de.ts";
import { usersTextsEn } from "../../src/texts/areas/users/en.ts";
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

describe("the German texts", () => {
  it.each([
    { area: "main", english: en, german: de },
    {
      area: "assistants",
      english: assistantsTextsEn,
      german: assistantsTextsDe,
    },
    { area: "audit log", english: auditLogTextsEn, german: auditLogTextsDe },
    { area: "consent", english: consentTextsEn, german: consentTextsDe },
    { area: "segments", english: segmentsTextsEn, german: segmentsTextsDe },
    { area: "settings", english: settingsTextsEn, german: settingsTextsDe },
    { area: "users", english: usersTextsEn, german: usersTextsDe },
  ])(
    "have the values and elements of the English ones: $area",
    ({ english, german }) => {
      assert.deepStrictEqual(placeholders(german), placeholders(english));
    }
  );
});
