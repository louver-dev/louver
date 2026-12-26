import { assert, describe, it } from "@effect/vitest";

import { queryFor } from "../../src/session/consent.ts";

describe(queryFor, () => {
  it.each([
    ["", "prompt=consent"],
    ["?prompt=none", "prompt=consent"],
    ["?prompt=login", "prompt=login+consent"],
    ["?resource=a&resource=b", "resource=a&resource=b&prompt=consent"],
  ])("asks for the consent if an assistant sends %j", (search, query) => {
    assert.strictEqual(queryFor("/oauth2/authorize", search), query);
  });

  it("leaves other requests as they are", () => {
    assert.strictEqual(
      queryFor("/oauth2/token", "?prompt=none"),
      "prompt=none"
    );
  });
});
