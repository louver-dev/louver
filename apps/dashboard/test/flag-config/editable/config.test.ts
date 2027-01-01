import { describe, expect, it } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { editable, finish } from "#dashboard/flag-config/editable/config.ts";
import { editAll } from "#test/setup/flag-config.ts";

const dividedInto = (...weights: readonly number[]) => {
  const split = Arr.zipWith(
    ["off", "on", "blue"],
    weights,
    (variant, weight) => ({ variant, weight })
  );

  const serve = { split, kind: "user", type: "rollout" as const };

  return {
    fallthrough: serve,
    offVariant: "off",
    on: true,
    rules: [{ conditions: [], id: "rule", serve }],
    targets: [],
  } satisfies FlagConfig;
};

const typeInBoth = (text: string) =>
  Arr.map([Option.none(), Option.some("rule")], (place) =>
    ConfigEdit.ChangedShare({ place, text, variant: "on" })
  );

describe(finish, () => {
  it.each([
    { base: dividedInto(50_000, 50_000, 0), name: "with" },
    { base: dividedInto(50_000, 50_000), name: "without" },
  ])(
    "takes what was saved $name a 0 % when the person types the old share again",
    ({ base }) => {
      const same = editAll(base, [...typeInBoth("30"), ...typeInBoth("50")]);

      expect(finish(same, base)).toStrictEqual(base);
    }
  );

  it("leaves out a variant with 0 % that the saved version does not have any more", () => {
    const before = editable(dividedInto(40_000, 60_000, 0));
    const saved = dividedInto(30_000, 70_000);

    expect(finish(before, saved)).toStrictEqual(dividedInto(40_000, 60_000));
  });

  it("still divides by the new kind when the person types the 0 % of another variant", () => {
    const shares = dividedInto(0, 100_000);

    const base = {
      ...shares,
      fallthrough: { ...shares.fallthrough, kind: "organization" },
    };

    const next = editAll(base, [
      ConfigEdit.PickedKind({ kind: "user", place: Option.none() }),
      ConfigEdit.ChangedShare({
        place: Option.none(),
        text: "0.",
        variant: "off",
      }),
    ]);

    expect(finish(next, base).fallthrough).toStrictEqual({
      kind: "user",
      split: [{ variant: "on", weight: 100_000 }],
      type: "rollout",
    });
  });
});
