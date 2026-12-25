import { describe, expect, it } from "@effect/vitest";

import { servingIn } from "../../src/domain/serving.ts";
import { production, staging } from "../setup/kiosk.ts";
import { flagOf, serves } from "../setup/overview.ts";

const half = {
  kind: "user",
  split: [
    { variant: "on", weight: 50_000 },
    { variant: "off", weight: 50_000 },
  ],
  type: "rollout",
} as const;

const colors = {
  defaultVariants: { off: "gray", on: "blue" },
  variants: [
    { id: "gray", value: "#888" },
    { id: "blue", value: "#00f" },
    { id: "red", value: "#f00" },
  ],
} as const;

describe("the state of a flag", () => {
  it.each([
    { environments: [], state: "new" },
    { environments: [serves({ revision: 0 })], state: "new" },
    { environments: [serves({ environmentId: staging.id })], state: "new" },
    { environments: [serves({ on: false, rules: 1 })], state: "off" },
    {
      environments: [
        serves({ fallthrough: { type: "variant", variant: "off" } }),
      ],
      state: "off",
    },
    { environments: [serves()], state: "on" },
    { environments: [serves({ fallthrough: half })], state: "partial" },
    { environments: [serves({ rules: 1 })], state: "partial" },
    { environments: [serves({ targets: 1 })], state: "partial" },
  ])("is $state for $environments", ({ environments, state }) => {
    expect(servingIn(flagOf(1, { environments }), production.id).state).toBe(
      state
    );
  });

  it("puts the variant for an off flag last, and leaves out what nobody gets", () => {
    const flag = flagOf(1, {
      ...colors,
      environments: [
        serves({
          fallthrough: {
            kind: "user",
            split: [
              { variant: "gray", weight: 90_000 },
              { variant: "blue", weight: 0 },
              { variant: "red", weight: 10_000 },
            ],
            type: "rollout",
          },
          offVariant: "gray",
        }),
      ],
    });

    expect(servingIn(flag, production.id).shares).toStrictEqual([
      { share: 0.1, tone: "sky", variant: "red" },
      { share: 0.9, tone: "stone", variant: "gray" },
    ]);
  });
});
