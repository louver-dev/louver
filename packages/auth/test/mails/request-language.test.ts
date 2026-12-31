import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { requestLanguage } from "#auth/mails/request-language.ts";

const languageOf = requestLanguage("https://flags.example.com");

it.effect.each([
  {
    headers: {
      "accept-language": "de",
      cookie: "a=b; louver.language=en",
    },
    language: "en",
    why: "the picked one",
  },
  {
    headers: { "accept-language": "fr-CH, de-AT;q=0.9, en;q=0.8" },
    language: "de",
    why: "the first one that Louver speaks",
  },
  {
    headers: { "accept-language": "fr", cookie: "louver.language=fr" },
    language: "en",
    why: "English without another one",
  },
])("a mail has the language $language, $why", ({ headers, language }) =>
  Effect.sync(() => {
    assert.strictEqual(languageOf({ headers: new Headers(headers) }), language);
  })
);
