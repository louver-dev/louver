import { nothingSaved, rulesetOf } from "@louver/core/saved";
import { describe, expect, it } from "vite-plus/test";

import { flagWith } from "#test/setup/rulesets.ts";

describe(rulesetOf, () => {
  it("leaves out everything that only people read, and all SDK keys", () => {
    const flag = flagWith({});
    const segment = { excluded: [], included: [], rules: [] };
    const texts = { description: "For one customer", name: "Secret plan" };

    const saved = {
      ...nothingSaved,
      flags: { plan: { ...flag, ...texts, maintainer: "p1", tags: ["shop"] } },
      sdkKeys: {
        "key-1": {
          createdAt: "2027-01-01T09:30:00.000Z",
          hash: "0".repeat(64),
          kind: "server" as const,
          lastCharacters: "0a1B",
          name: "Shop",
        },
      },
      segments: { testers: { ...segment, ...texts } },
      version: 3,
    };

    expect(rulesetOf(saved)).toStrictEqual({
      flags: { plan: flag },
      segments: { testers: segment },
      version: 3,
    });
  });
});
