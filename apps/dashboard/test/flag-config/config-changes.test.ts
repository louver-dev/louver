import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import {
  ConfigChange,
  changesBetween,
} from "../../src/flag-config/config-changes.ts";
import { anyConfig } from "../setup/flag-config.ts";

const rule = (id: string, variant = "on") => ({
  id,
  conditions: [],
  serve: { type: "variant" as const, variant },
});

const config = {
  fallthrough: { type: "variant" as const, variant: "off" },
  offVariant: "off",
  on: true,
  rules: Arr.map(["r1", "r2", "r3", "r4"], (id) => rule(id)),
  targets: [
    { keys: ["ann", "bob"], kind: "user", variant: "on" },
    { keys: ["cem"], kind: "user", variant: "off" },
  ],
};

describe(changesBetween, () => {
  it.effect.prop(
    "finds nothing in the same configuration",
    { config: anyConfig },
    ({ config: any }) =>
      Effect.sync(() => {
        expect(changesBetween(any, any)).toStrictEqual([]);
      })
  );

  it("says that one rule moved, not that the others made room", () => {
    const rules = Arr.map(["r4", "r1", "r2", "r3"], (id) => rule(id));

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.MovedRule({ after: 1, before: 4, rule: rule("r4") }),
    ]);
  });

  it("says that the order is new when several rules moved", () => {
    const rules = Arr.map(["r3", "r2", "r1", "r4"], (id) => rule(id));

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.ReorderedRules({
        moved: ["r2", "r1"],
        places: [3, 2, 1, 4],
      }),
    ]);
  });

  it("finds a new order of the exceptions when it decides about somebody", () => {
    const first = { keys: ["ann"], kind: "user", variant: "on" };
    const second = { keys: ["kiosk"], kind: "organization", variant: "off" };
    const before = { ...config, targets: [first, second] };
    const after = { ...config, targets: [second, first] };

    expect(changesBetween(before, after)).toStrictEqual([
      ConfigChange.ReorderedTargets({
        after: after.targets,
        before: before.targets,
      }),
    ]);
  });

  it("does not call a rule moved when another one is gone or new", () => {
    const rules = Arr.map(["r5", "r2", "r3", "r4"], (id) => rule(id));

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.RemovedRule({ place: 1, rule: rule("r1") }),
      ConfigChange.AddedRule({ place: 1, rule: rule("r5") }),
    ]);
  });

  it("names a rule by its new place", () => {
    const rules = [rule("r2"), rule("r3", "blue"), rule("r4")];

    expect(changesBetween(config, { ...config, rules })).toStrictEqual([
      ConfigChange.RemovedRule({ place: 1, rule: rule("r1") }),
      ConfigChange.ChangedServe({
        after: { type: "variant", variant: "blue" },
        before: { type: "variant", variant: "on" },
        place: 2,
      }),
    ]);
  });

  it("puts targets with the same change together", () => {
    const targets = [
      { keys: ["dan", "cem", "eva"], kind: "user", variant: "on" },
    ];

    expect(changesBetween(config, { ...config, targets })).toStrictEqual([
      ConfigChange.ChangedTargets({
        after: Option.none(),
        before: Option.some("on"),
        keys: ["ann", "bob"],
        kind: "user",
      }),
      ConfigChange.ChangedTargets({
        after: Option.some("on"),
        before: Option.some("off"),
        keys: ["cem"],
        kind: "user",
      }),
      ConfigChange.ChangedTargets({
        after: Option.some("on"),
        before: Option.none(),
        keys: ["dan", "eva"],
        kind: "user",
      }),
    ]);
  });
});
