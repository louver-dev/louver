import { describe, expect, it } from "@effect/vitest";
import * as Str from "effect/String";

import { hasEmail } from "#dashboard/domain/has-email.ts";

const decomposed = Str.normalize("NFD")("josé@müller.example");

describe(hasEmail, () => {
  it.each([
    "ada@example.com",
    "josé@müller.example",
    decomposed,
    "ada@xn--mller-kva.xn--p1ai",
    '4711, "ada@example.com"',
    "4711\nada.lovelace+test@mail.x.com\n4712",
    "Ada Lovelace <ada@example.com>",
    "“ada@example.com”",
    "ada@example.co.",
  ])("finds the email in %j", (text) => {
    expect(hasEmail(text)).toBe(true);
  });

  it.each([
    "@example.com",
    '"@example.com"',
    "4711,@example.com",
    "*@example.com",
    "+test@example.com",
    "-ext@example.com",
    "ada@example",
    "checkout@2.14.0",
  ])("finds none in %j", (text) => {
    expect(hasEmail(text)).toBe(false);
  });
});
