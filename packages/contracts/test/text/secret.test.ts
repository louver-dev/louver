import { assert, describe, it } from "@effect/vitest";
import { withoutSecrets } from "@louver/contracts/secret";
import * as Str from "effect/String";

const random = `${Str.repeat(8)("aB3-_")}x7Q`;
const key = `louver_server_${random}`;
const first = (length: number) => Str.takeLeft(random, length);

describe(withoutSecrets, () => {
  it.each([
    { kept: "_x7Q", text: key, title: "a whole secret" },
    { kept: "_x7Q", text: `sdkKey: "${key}",`, title: "a line of code" },
    { kept: "_x7Q", text: `${key}_old`, title: "more characters after it" },
    { kept: "_x7Q", text: `louver_token_${random}`, title: "an access token" },
    {
      kept: "_x7Q",
      text: `louver_server_${key}`,
      title: "a secret after a second beginning",
    },
    {
      kept: "louver_server_",
      text: `louver_server_${first(42)}`,
      title: "a secret without its last character",
    },
    {
      kept: "louver_client_",
      text: `key louver_client_${first(20)} of the shop`,
      title: "20 characters of a secret",
    },
  ])("leaves almost nothing of $title", ({ kept, text }) => {
    assert.strictEqual(withoutSecrets(text), kept);
  });

  it.each([
    "",
    "louver_server_",
    "louver_server_prod",
    `louver_server_${first(19)}`,
    "louver_client_of_the_shop_in_the_main_street_of_the_old_town",
    "LOUVER_SERVER_KEY_FOR_PRODUCTION_IN_EUROPE",
    "New checkout",
    "mira@example.com",
    "0198c5f2-7f6e-7c3a-9d53-2b1f0a4c6e88",
    random,
  ])("keeps %s", (text) => {
    assert.strictEqual(withoutSecrets(text), text);
  });

  it("reads a long text with many beginnings at once", () => {
    const text = Str.repeat(8000)("louver_server_a-");

    assert.strictEqual(withoutSecrets(text), text);
  });
});
