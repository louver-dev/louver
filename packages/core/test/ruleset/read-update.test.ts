import { evaluate } from "@louver/core/evaluate";
import { readUpdate } from "@louver/core/ruleset/read-update";
import { describe, expect, it } from "vite-plus/test";

const more = { since: "a newer version of Louver" };

const updateWith = ({
  condition = { type: "segment" },
  flag = {},
  rule = {},
  segmentRule = {},
  serve = { type: "variant", variant: "on" },
  test = { operator: "in", values: ["pro"] },
}: {
  readonly condition?: object;
  readonly flag?: object;
  readonly rule?: object;
  readonly segmentRule?: object;
  readonly serve?: object;
  readonly test?: object;
}) => ({
  ...more,
  flags: {
    checkout: {
      ...more,
      clientSide: false,
      fallthrough: { ...more, type: "variant", variant: "off" },
      offVariant: "off",
      on: true,
      rules: [
        {
          ...more,
          conditions: [
            { ...more, negate: false, segment: "pro", ...condition },
          ],
          id: "pro",
          serve: { ...more, ...serve },
          ...rule,
        },
      ],
      salt: "salt",
      targets: [{ ...more, keys: ["ada"], kind: "user", variant: "on" }],
      variants: [
        { ...more, id: "on", value: true },
        { ...more, id: "off", value: false },
      ],
      ...flag,
    },
  },
  removed: { ...more, flags: [], segments: [] },
  segments: {
    pro: {
      ...more,
      excluded: [{ ...more, keys: ["grace"], kind: "user" }],
      included: [],
      rules: [
        {
          ...more,
          conditions: [
            {
              ...more,
              attribute: "plan",
              kind: "user",
              negate: false,
              test: { ...more, ...test },
              type: "attribute",
            },
          ],
          ...segmentRule,
        },
      ],
    },
  },
  version: 1,
});

const read = (change: Parameters<typeof updateWith>[0]) =>
  readUpdate(JSON.stringify(updateWith(change)));

describe(readUpdate, () => {
  it("does not repeat rules that are not JSON", () => {
    const text = '{"flags":{"checkout":{"targets":[{"keys":["ada"';

    expect(() => readUpdate(text)).toThrow(
      new Error(
        "Louver cannot read the rules from the server, because they are not JSON. Check the address"
      )
    );
  });

  it("ignores new fields of a newer server", () => {
    const ruleset = read({});

    const answers = ["ada", "grace", "linus"].map((key) =>
      evaluate(ruleset, "checkout", { user: { key, plan: "pro" } })
    );

    expect(answers).toMatchObject([
      { value: true },
      { value: false },
      { value: true },
    ]);
  });

  it.each([
    { change: { condition: { type: "time" } }, name: "condition" },
    { change: { serve: { type: "schedule" } }, name: "way to serve" },
    { change: { test: { operator: "matches" } }, name: "operator" },
    { change: { flag: { type: "experiment" } }, name: "type of a flag" },
    { change: { rule: { type: "scheduled" } }, name: "type of a rule" },
    {
      change: { segmentRule: { type: "scheduled" } },
      name: "type of a rule in a segment",
    },
    { change: { flag: { on: "soon" } }, name: "value of a known field" },
  ])("refuses an unknown $name, and asks for an update", ({ change }) => {
    expect(() => read(change)).toThrow("update Louver in this app");
  });
});
