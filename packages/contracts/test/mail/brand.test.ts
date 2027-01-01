import { assert, describe, it } from "@effect/vitest";
import {
  LogoSchema,
  MailBrandSchema,
  logoLimits,
  logoSize,
} from "@louver/contracts/mail/brand";
import * as Base64 from "effect/encoding/Base64";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { logoOf } from "#test/setup/logo.ts";

const { bytes, height, width } = logoLimits;

describe("the brand in the mails", () => {
  it("knows the size of the largest logo", () => {
    const logo = LogoSchema.make(logoOf(width, height, bytes));

    assert.deepStrictEqual(logoSize(logo), { height, width });
  });

  it.each([
    { logo: logoOf(width + 1, height), what: "a PNG that is too wide" },
    { logo: logoOf(width, height + 1), what: "a PNG that is too high" },
    { logo: logoOf(width, height, bytes + 1), what: "a PNG that is too heavy" },
    {
      logo: `${logoOf(width, height)}${Str.repeat(2 * bytes)("\n")}`,
      what: "a PNG with many line breaks",
    },
    { logo: logoOf(0, height), what: "a PNG without a width" },
    { logo: Str.takeLeft(28)(logoOf(width, height)), what: "half a size" },
    { logo: Base64.encode("GIF89a"), what: "another picture" },
    { logo: "https://example.com/logo.png", what: "an address" },
  ])("takes no logo that is $what", ({ logo }) => {
    assert.isFalse(Schema.is(LogoSchema)(logo));
  });

  it.each([
    { expected: true, name: "Müller & Söhne <Flags> 🚩" },
    { expected: false, name: "Louver\r\nBcc: eve@example.com" },
    { expected: false, name: "Louver\u2028Flags" },
    { expected: false, name: "" },
  ])("takes the name $name: $expected", ({ expected, name }) => {
    assert.strictEqual(Schema.is(MailBrandSchema)({ name }), expected);
  });
});
