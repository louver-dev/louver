import { describe, expect, it } from "@effect/vitest";
import { ServeSchema } from "@louver/contracts/ruleset/serve";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  weightsOf,
  withWeight,
  withoutEmptyShares,
} from "../../src/flag-config/shares.ts";
import { anyConfig } from "../setup/flag-config.ts";

const variants = ["off", "on", "blue"];

const isValid = Schema.is(ServeSchema);

const anyServe = Arbitrary.map(anyConfig, ({ fallthrough }) => fallthrough);

const split = (...weights: readonly number[]) => ({
  kind: "user",
  split: Arr.map(weights, (weight, index) => ({
    weight,
    variant: Option.getOrThrow(Arr.get(variants, index)),
  })),
  type: "rollout" as const,
});

const weights = (serve: Parameters<typeof weightsOf>[0]) =>
  Arr.map(weightsOf(serve, variants), ({ weight }) => weight);

describe("shares", () => {
  it.effect.prop(
    "add up to 100 % after any change, and the changed variant gets what the person wrote",
    {
      serve: anyServe,
      variant: Schema.Literals(["off", "on", "blue"]),
      weight: Schema.Int.check(
        Schema.isBetween({ maximum: 100_000, minimum: 0 })
      ),
    },
    ({ serve, variant, weight }) =>
      Effect.sync(() => {
        const next = withWeight(serve, { variant, variants, weight });

        expect(isValid(next)).toBe(true);

        expect(isValid(withoutEmptyShares(next))).toBe(true);

        expect(weightsOf(next, variants)).toContainEqual({ variant, weight });
      })
  );

  it.each([
    { after: [80_000, 20_000, 0], before: split(90_000, 10_000, 0) },
    { after: [53_000, 20_000, 27_000], before: split(60_000, 10_000, 30_000) },
    { after: [40_000, 20_000, 40_000], before: split(0, 100_000, 0) },
    { after: [80_000, 20_000, 0], before: { type: "variant", variant: "off" } },
  ] as const)(
    "divide the rest like before: $before becomes $after",
    ({ after, before }) => {
      expect(
        weights(withWeight(before, { variants, variant: "on", weight: 20_000 }))
      ).toStrictEqual(after);
    }
  );

  it("are gone when one variant gets everything", () => {
    expect(withoutEmptyShares(split(0, 100_000, 0))).toStrictEqual({
      type: "variant",
      variant: "on",
    });
  });
});
