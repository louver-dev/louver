import { assert, describe, it } from "@effect/vitest";

import { environmentsNamed } from "../../src/projects/first-environments.ts";

describe(environmentsNamed, () => {
  it("has the picked ones with their keys, in the usual order", () => {
    assert.deepEqual(environmentsNamed(["Production", "Development"]), [
      { key: "development", name: "Development" },
      { key: "production", name: "Production" },
    ]);
  });
});
