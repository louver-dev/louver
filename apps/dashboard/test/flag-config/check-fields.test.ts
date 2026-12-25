import { describe, expect, it } from "@effect/vitest";

import { checkFields, segmentsIn } from "../../src/flag-config/check-fields.ts";
import { startConfig } from "../../src/flag-config/start-config.ts";

const plain = startConfig({ off: "off", on: "on" });

const country = {
  attribute: "country",
  kind: "user",
  negate: false,
  test: { operator: "in" as const, values: ["DE"] },
  type: "attribute" as const,
};

const plan = { ...country, attribute: "plan", kind: "organization" };

const inBeta = { negate: false, segment: "beta", type: "segment" as const };

const config = {
  ...plain,
  fallthrough: {
    kind: "device",
    split: [{ variant: "on", weight: 100_000 }],
    type: "rollout" as const,
  },
  rules: [
    {
      conditions: [country, inBeta],
      id: "r1",
      serve: { type: "variant" as const, variant: "on" },
    },
    {
      conditions: [inBeta, country],
      id: "r2",
      serve: { type: "variant" as const, variant: "on" },
    },
  ],
};

const beta = {
  excluded: [],
  included: [{ keys: ["shop"], kind: "team" }],
  rules: [{ conditions: [plan] }],
};

describe("what an answer can depend on", () => {
  it("is only the person when a flag has no rules", () => {
    expect(checkFields(plain, [])).toStrictEqual([
      { attribute: "key", kind: "user" },
    ]);
  });

  it("is each attribute of a rule or of a segment, after the key of its kind", () => {
    expect(checkFields(config, [beta])).toStrictEqual([
      { attribute: "key", kind: "user" },
      { attribute: "country", kind: "user" },
      { attribute: "key", kind: "device" },
      { attribute: "key", kind: "team" },
      { attribute: "key", kind: "organization" },
      { attribute: "plan", kind: "organization" },
    ]);
  });

  it("names each segment once", () => {
    expect(segmentsIn(config)).toStrictEqual(["beta"]);
  });
});
