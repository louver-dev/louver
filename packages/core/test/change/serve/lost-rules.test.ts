import { deleteUser } from "@louver/core/change/delete-user";
import { serve } from "@louver/core/change/serve";
import { describe, expect, it } from "vite-plus/test";

import {
  changeCheckout,
  checkout,
  savedAfter,
  serveColor,
  servedTo,
  turnOn,
} from "#test/setup/changes.ts";

const plan = {
  attribute: "plan",
  kind: "user",
  negate: false,
  test: { operator: "in", values: ["pro"] },
  type: "attribute",
} as const;

const servedRule = {
  conditions: [plan],
  id: "where-1",
  serve: { type: "variant", variant: "on" },
} as const;

const halfOf = (kind: string, others: string) =>
  ({
    kind,
    split: [
      { variant: "on", weight: 50_000 },
      { variant: others, weight: 50_000 },
    ],
    type: "rollout",
  }) as const;

describe(serve, () => {
  it.each([
    {
      name: "a rule with an id of its own",
      part: { rules: [{ ...servedRule, id: "from-the-dashboard" }] },
    },
    {
      name: "a rule for another value",
      part: {
        rules: [{ ...servedRule, serve: { type: "variant", variant: "off" } }],
      },
    },
    {
      name: "a rule for teams",
      part: {
        rules: [{ ...servedRule, conditions: [{ ...plan, kind: "team" }] }],
      },
    },
    {
      name: "a rule for everyone without a plan",
      part: {
        rules: [{ ...servedRule, conditions: [{ ...plan, negate: true }] }],
      },
    },
    {
      name: "a rule for a percentage of teams",
      part: { rules: [{ ...servedRule, serve: halfOf("team", "off") }] },
    },
    {
      name: "a rule that compares in another way",
      part: {
        rules: [
          {
            ...servedRule,
            conditions: [
              { ...plan, test: { operator: "contains", values: ["pro"] } },
            ],
          },
        ],
      },
    },
    {
      name: "a rule for the key of a user",
      part: {
        rules: [{ ...servedRule, conditions: [{ ...plan, attribute: "key" }] }],
      },
    },
    {
      name: "a rule without a condition",
      part: { rules: [{ ...servedRule, conditions: [] }] },
    },
    {
      name: "a rule with two conditions for the same attribute",
      part: { rules: [{ ...servedRule, conditions: [plan, plan] }] },
    },
    {
      name: "a percentage of its own for one of two groups",
      part: {
        rules: [
          servedRule,
          { ...servedRule, id: "where-2", serve: halfOf("user", "off") },
        ],
      },
    },
    {
      name: "a group with a percentage of 100 in two parts",
      part: {
        rules: [
          {
            ...servedRule,
            serve: {
              ...halfOf("user", "off"),
              split: [
                { variant: "on", weight: 100_000 },
                { variant: "off", weight: 0 },
              ],
            },
          },
        ],
      },
    },
    {
      name: "a group and a percentage of the others",
      part: { fallthrough: halfOf("user", "off"), rules: [servedRule] },
    },
    {
      name: "an exception for the other value",
      part: { targets: [{ keys: ["ada"], kind: "user", variant: "off" }] },
    },
    {
      name: "a percentage of teams",
      part: { fallthrough: halfOf("team", "off") },
    },
    {
      name: "an exception for a team",
      part: { targets: [{ keys: ["shop"], kind: "team", variant: "on" }] },
    },
    {
      name: "a percentage with three parts",
      part: {
        fallthrough: {
          kind: "user",
          split: [
            { variant: "on", weight: 50_000 },
            { variant: "off", weight: 25_000 },
            { variant: "late", weight: 25_000 },
          ],
          type: "rollout",
        },
        variants: [
          { id: "on", value: true },
          { id: "off", value: false },
          { id: "late", value: "late" },
        ],
      },
    },
    {
      name: "a percentage that gives the others a third value",
      part: {
        fallthrough: halfOf("user", "late"),
        variants: [
          { id: "on", value: true },
          { id: "off", value: false },
          { id: "late", value: "late" },
        ],
      },
    },
  ] as const)("does not delete $name that `changeFlag` made", ({ part }) => {
    const before = [turnOn(), changeCheckout(part)];

    expect(() => savedAfter(...before, turnOn())).toThrow(
      expect.objectContaining({
        key: "checkout",
        name: "RulesWouldBeLostError",
      })
    );

    expect(
      servedTo(savedAfter(...before, turnOn({ replace: true })), checkout, {
        key: "ada",
      })
    ).toBe(true);
  });

  it("does not take the value of a group away for another value", () => {
    const grouped = serveColor("red", { where: { plan: "pro" } });

    expect(() =>
      savedAfter(grouped, serveColor("blue", { where: { plan: "free" } }))
    ).toThrow(/would delete/u);
  });

  it("replaces the groups that are left after somebody deleted a user", () => {
    const groups = turnOn({
      where: [{ userId: "ada" }, { userId: ["ada", "ben"] }],
    });

    const user = { attributes: ["userId"], key: "ada", kind: "user" };
    const saved = savedAfter(groups, deleteUser(user));

    expect(saved.flags["checkout"]?.rules).toMatchObject([{ id: "where-2" }]);

    expect(
      servedTo(savedAfter(groups, deleteUser(user), turnOn()), checkout, {
        key: "cem",
      })
    ).toBe(true);
  });
});
