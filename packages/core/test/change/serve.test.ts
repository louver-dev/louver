import { changeFlag } from "@louver/core/change/flag-steps";
import type { ServeOptions } from "@louver/core/change/serve";
import { serve } from "@louver/core/change/serve";
import { simpleFlags } from "@louver/core/definition";
import { describe, expect, it } from "vite-plus/test";

import {
  changeCheckout,
  checkout,
  color,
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

const withoutPlan = Object.fromEntries([["plan", undefined]]);

const fromJavaScript: readonly {
  readonly options: ServeOptions;
  readonly problem: string;
}[] = [
  // @ts-expect-error The name of the option is wrong.
  { options: { percentage: 5 }, problem: 'options has "percentage"' },
  // @ts-expect-error This is a text and not a list.
  { options: { users: "ada" }, problem: "users is not a list" },
  // @ts-expect-error This is a text and not an object.
  { options: { where: "pro" }, problem: "where[0] is not an object" },
  // @ts-expect-error An attribute that is `undefined` says nothing about the group.
  { options: { where: withoutPlan }, problem: "values[0]" },
  // @ts-expect-error This is a text and not `false`.
  { options: { replace: "false" }, problem: "replace is not true or false" },
  // @ts-expect-error This is a text and not a number.
  { options: { percent: "20" }, problem: "percent is not a number" },
];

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
  it("serves to everyone without options, and only to the named users with `users`", () => {
    const ada = { key: "ada" };
    const ben = { key: "ben" };
    const everyone = savedAfter(serveColor("red"));
    const onlyAda = savedAfter(serveColor("red", { users: ["ada"] }));

    expect(servedTo(everyone, color, ben)).toBe("red");

    expect(servedTo(onlyAda, color, ada)).toBe("red");

    expect(servedTo(onlyAda, color, ben)).toBe("grey");
  });

  it("gives everyone else `false` if `true` is the default, and the default if somebody serves `false`", () => {
    const beta = simpleFlags.boolean("beta", { default: true });

    const step = (value: boolean) =>
      serve(beta, { options: { users: ["ada"] }, salt: "beta", value });

    const on = savedAfter(step(true));
    const off = savedAfter(step(false));

    expect(servedTo(on, beta, { key: "ben" })).toBe(false);

    expect(servedTo(off, beta, { key: "ada" })).toBe(false);

    expect(servedTo(off, beta, { key: "ben" })).toBe(true);
  });

  it("gives everyone the value of the others when somebody turns the flag off", () => {
    const beta = simpleFlags.boolean("beta", { default: true });
    const step = serve(beta, { options: {}, salt: "beta", value: false });

    const turnOff = changeFlag(beta, "beta", (flag) => ({
      ...flag,
      on: false,
    }));

    expect(servedTo(savedAfter(step, turnOff), beta, { key: "ada" })).toBe(
      true
    );
  });

  it("serves only to the group and the named users, after everyone had the value", () => {
    const saved = savedAfter(
      turnOn(),
      turnOn({ users: ["ada"], where: { plan: "pro" } })
    );

    const users = [{ key: "ada" }, { key: "ben", plan: "pro" }, { key: "cem" }];

    expect(users.map((user) => servedTo(saved, checkout, user))).toStrictEqual([
      true,
      true,
      false,
    ]);
  });

  it("serves to nobody if the list of users is empty", () => {
    const saved = savedAfter(turnOn(), turnOn({ users: [] }));

    expect(servedTo(saved, checkout, { key: "ada" })).toBe(false);
  });

  it("replaces the call before it", () => {
    const saved = savedAfter(
      turnOn({ users: ["ada"], where: { plan: "pro" } }),
      turnOn({ percent: 0 })
    );

    expect(servedTo(saved, checkout, { key: "ada", plan: "pro" })).toBe(false);
  });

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

  it.each<{ readonly options: ServeOptions; readonly problem: string }>([
    { options: { percent: 101 }, problem: "percent is not a number" },
    { options: { percent: -1 }, problem: "percent is not a number" },
    { options: { percent: Number.NaN }, problem: "percent is not a number" },
    { options: { percent: 0.0001 }, problem: "percent is too close to 0" },
    { options: { percent: 99.9999 }, problem: "percent is too close to 0" },
    { options: { where: [] }, problem: "where is an empty list" },
    { options: { where: {} }, problem: "where[0] has no attribute" },
    {
      options: { where: [{ plan: "pro" }, { plan: [] }] },
      problem: "where[1] has an empty list",
    },
    {
      options: { where: { key: "ada" } },
      problem: "where[0] has the key of a user",
    },
    {
      options: { users: [""] },
      problem: "flags.checkout.targets[0].keys[0] is not a text",
    },
  ])("refuses $options", ({ options, problem }) => {
    expect(() => savedAfter(turnOn(options))).toThrow(problem);
  });

  it.each(fromJavaScript)("refuses $options", ({ options, problem }) => {
    expect(() => savedAfter(turnOn(options))).toThrow(problem);
  });

  it("refuses a setting that is undefined, because it would change who gets the value", () => {
    const unset = Object.fromEntries([["percent", undefined]]);

    expect(() => savedAfter(turnOn(unset))).toThrow("percent is undefined");
  });

  it("refuses a value that the app would not get", () => {
    const size = {
      ...color,
      parse: simpleFlags.oneOf("size", { default: "s", values: ["s", "m"] })
        .parse,
    };

    const step = serve(size, { options: {}, salt: "size", value: "l" });

    expect(() => savedAfter(step)).toThrow(
      "value is not a value that the flag accepts"
    );
  });
});
