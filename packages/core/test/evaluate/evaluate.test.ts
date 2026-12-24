import type { Condition } from "@louver/core/condition";
import type { ContextEntry } from "@louver/core/context";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import type { Reason } from "@louver/core/evaluation";
import type { Serve } from "@louver/core/serve";
import { describe, expect, it } from "vite-plus/test";

import { flagWith, rulesetWith, serve } from "../setup/rulesets.ts";

const user = { key: "u1" };

const everyoneTo = (variant: string, kind = "user") =>
  ({
    kind,
    split: [{ variant, weight: 100_000 }],
    type: "rollout",
  }) satisfies Serve;

const served = (variant: string, reason: Reason) => ({
  reason,
  variant,
  type: "served",
  value: `value of ${variant}`,
});

describe(evaluate, () => {
  it.each(["missing", "constructor", "toString", "__proto__"])(
    "does not find the flag %s",
    (flag) => {
      expect(evaluate(rulesetWith({}), flag, { user })).toStrictEqual({
        error: "flagNotFound",
        type: "notServed",
      });
    }
  );

  it.each([
    { offVariant: "gone", on: false },
    { targets: [{ keys: ["u1"], kind: "user", variant: "gone" }] },
    { rules: [{ conditions: [], id: "everyone", serve: serve("gone") }] },
    { fallthrough: everyoneTo("gone") },
  ])("serves nothing when the variant does not exist: %j", (flag) => {
    expect(evaluate(rulesetWith(flag), "checkout", { user })).toStrictEqual({
      error: "variantNotFound",
      type: "notServed",
    });
  });

  it("serves the off variant while the flag is off, whatever else matches", () => {
    const ruleset = rulesetWith({
      on: false,
      rules: [{ conditions: [], id: "everyone", serve: serve("second") }],
      targets: [{ keys: ["u1"], kind: "user", variant: "first" }],
    });

    expect(evaluate(ruleset, "checkout", { user })).toStrictEqual(
      served("off", { type: "off" })
    );
  });

  it("asks targets first, then rules in order, then the fallthrough", () => {
    const targets = [
      { keys: ["u1"], kind: "organization", variant: "second" },
      { keys: ["u0", "u1"], kind: "user", variant: "first" },
      { keys: ["u1"], kind: "user", variant: "second" },
    ];

    const onlyPro: Condition = {
      attribute: "plan",
      kind: "user",
      negate: false,
      test: { operator: "in", values: ["pro"] },
      type: "attribute",
    };

    const onlyGerman: Condition = {
      ...onlyPro,
      attribute: "country",
      test: { operator: "in", values: ["de"] },
    };

    const ruleset = rulesetWith({
      rules: [
        {
          conditions: [onlyPro, onlyGerman],
          id: "both",
          serve: serve("first"),
        },
        { conditions: [onlyPro], id: "pro", serve: everyoneTo("second") },
      ],
      targets,
    });

    const evaluateFor = (entry: ContextEntry) =>
      evaluate(ruleset, "checkout", { user: entry });

    expect({
      both: evaluateFor({ country: "de", key: "u2", plan: "pro" }),
      neither: evaluateFor({ country: "de", key: "u2" }),
      organization: evaluate(ruleset, "checkout", {
        organization: { key: "u1" },
        user,
      }),
      pro: evaluateFor({ country: "at", key: "u2", plan: "pro" }),
      target: evaluateFor({ country: "de", key: "u1", plan: "pro" }),
    }).toStrictEqual({
      both: served("first", { rollout: false, rule: "both", type: "rule" }),
      neither: served("rest", { rollout: false, type: "fallthrough" }),
      organization: served("second", { kind: "organization", type: "target" }),
      pro: served("second", { rollout: true, rule: "pro", type: "rule" }),
      target: served("first", { kind: "user", type: "target" }),
    });
  });

  it("skips a matching rule whose rollout kind is missing", () => {
    const ruleset = rulesetWith({
      rules: [
        {
          conditions: [],
          id: "by organization",
          serve: everyoneTo("first", "organization"),
        },
        { conditions: [], id: "everyone", serve: serve("second") },
      ],
    });

    expect(evaluate(ruleset, "checkout", { user })).toStrictEqual(
      served("second", { rollout: false, rule: "everyone", type: "rule" })
    );
  });

  it.each(["organization", "toString"])(
    "serves the off variant when the fallthrough rolls out by the missing kind %s",
    (kind) => {
      const ruleset = rulesetWith({ fallthrough: everyoneTo("first", kind) });

      expect(evaluate(ruleset, "checkout", { user })).toStrictEqual(
        served("off", { kind, type: "missingContext" })
      );
    }
  );
});

describe(evaluateClientSide, () => {
  it("returns only the values of served client-side flags", () => {
    const shown = flagWith({ clientSide: true });

    const flags = Object.fromEntries([
      ["shown", shown],
      ["hidden", flagWith({})],
      ["broken", flagWith({ clientSide: true, variants: [] })],
      [
        "__proto__",
        flagWith({
          clientSide: true,
          targets: [{ keys: ["u1"], kind: "user", variant: "first" }],
        }),
      ],
    ]);

    const result = evaluateClientSide(
      { flags, segments: {}, version: 1 },
      { user }
    );

    expect(Object.entries(result.flags)).toStrictEqual([
      ["shown", "value of rest"],
      ["__proto__", "value of first"],
    ]);
  });
});
