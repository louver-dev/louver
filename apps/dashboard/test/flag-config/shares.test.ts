import { describe, expect, it } from "@effect/vitest";
import { evaluate } from "@louver/core/evaluate";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";

import { withWeight } from "#dashboard/flag-config/shares.ts";
import type { Split } from "#dashboard/flag-config/shares.ts";

const whole = 100_000;

const WeightSchema = Schema.Int.check(
  Schema.isBetween({ maximum: whole, minimum: 0 })
);

const PositionSchema = Schema.Int.check(
  Schema.isBetween({ maximum: 4, minimum: 0 })
);

const splitOf = (weights: readonly number[]) =>
  Arr.map(weights, (weight, index) => ({ variant: `${index}`, weight }));

const weightsOf = (split: Split) => Arr.map(split, ({ weight }) => weight);

const inPercent = (weights: readonly number[]) =>
  Arr.map(weights, (part) => part / 1000);

const toWeights = (cuts: readonly number[]) => {
  const ends = [0, ...Arr.sort(cuts, Order.Number), whole];

  return Arr.zipWith(Arr.drop(ends, 1), ends, (end, start) => end - start);
};

const usersOf = (split: Split, variant: string) => {
  const flag = {
    clientSide: false,
    fallthrough: { split, kind: "user", type: "rollout" as const },
    offVariant: "0",
    on: true,
    rules: [],
    salt: "salt",
    targets: [],
    variants: Arr.map(split, ({ variant: id }) => ({ id, value: id })),
  };

  const ruleset = { flags: { flag }, segments: {}, version: 1 };

  return new Set(
    Arr.filter(
      Arr.makeBy(1000, (index) => `user-${index}`),
      (key) => {
        const served = evaluate(ruleset, "flag", { user: { key } });

        return served.type === "served" && served.variant === variant;
      }
    )
  );
};

const ChangeSchema = Schema.Struct({
  by: Schema.Int.check(Schema.isBetween({ maximum: 3, minimum: 1 })),
  cuts: Schema.Array(WeightSchema).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(3)
  ),
  position: PositionSchema,
  step: Schema.Literals([1, 100, 1000]),
  withoutShare: PositionSchema,
});

const changeAround = ({
  by,
  cuts,
  position,
  step,
  withoutShare,
}: typeof ChangeSchema.Type) => {
  const weights = toWeights(cuts);
  const place = withoutShare % (weights.length + 1);

  const before = splitOf([
    ...Arr.take(weights, place),
    0,
    ...Arr.drop(weights, place),
  ]);

  const { variant, weight } = Arr.getUnsafe(before, position % before.length);

  const next = Num.clamp((Math.round(weight / step) + by) * step, {
    maximum: whole,
    minimum: 0,
  });

  const after = withWeight(before, { variant, weight: next });

  const growth = Arr.zipWith(
    weightsOf(after),
    weightsOf(before),
    (now, last) => now - last
  );

  return {
    after: usersOf(after, variant),
    before: usersOf(before, variant),
    growthOfOthers: Arr.remove(growth, position % before.length),
  };
};

describe(withWeight, () => {
  it.effect.prop(
    "takes a variant from nobody when its share goes up, because no other one grows",
    ChangeSchema.fields,
    (change) =>
      Effect.sync(() => {
        const { after, before, growthOfOthers } = changeAround(change);

        expect(before.difference(after)).toStrictEqual(new Set());

        expect(
          Arr.filter(growthOfOthers, (growth) => growth > 0)
        ).toStrictEqual([]);
      }),
    { arbitrary: { runs: 1000 } }
  );

  it.effect.prop(
    "gives a variant to nobody new when its share goes down, because no other one shrinks",
    ChangeSchema.fields,
    ({ by, ...change }) =>
      Effect.sync(() => {
        const { after, before, growthOfOthers } = changeAround({
          ...change,
          by: -by,
        });

        expect(after.difference(before)).toStrictEqual(new Set());

        expect(
          Arr.filter(growthOfOthers, (growth) => growth < 0)
        ).toStrictEqual([]);
      }),
    { arbitrary: { runs: 1000 } }
  );

  it("gives the others a decimal when whole percents would take the raised variant from somebody", () => {
    const before = splitOf([10_700, 20_000, 10_700, 58_600]);
    const after = withWeight(before, { variant: "1", weight: 21_000 });

    expect(inPercent(weightsOf(after))).toStrictEqual([10.6, 21, 10.5, 57.9]);

    expect(usersOf(before, "1").isSubsetOf(usersOf(after, "1"))).toBe(true);
  });

  it("gives the others a decimal when whole percents would give the lowered variant to somebody new", () => {
    const before = splitOf([18_400, 63_200, 18_400]);
    const after = withWeight(before, { variant: "1", weight: 63_000 });

    expect(inPercent(weightsOf(after))).toStrictEqual([18.5, 63, 18.5]);

    expect(usersOf(after, "1").isSubsetOf(usersOf(before, "1"))).toBe(true);
  });

  it.effect.prop(
    "gives the variant its weight, and the others the whole rest without losing one",
    {
      cuts: Schema.Array(WeightSchema).check(Schema.isMaxLength(5)),
      weight: WeightSchema,
    },
    ({ cuts, weight }) =>
      Effect.sync(() => {
        const before = toWeights(cuts);

        const [changed, ...others] = weightsOf(
          withWeight(splitOf(before), { variant: "0", weight })
        );

        const receiving = Arr.filter(Arr.drop(before, 1), (part) => part > 0);
        const isAlone = before.length === 1;
        const rest = isAlone ? 0 : whole - weight;

        expect(changed).toBe(whole - rest);

        expect(Num.sumAll(others)).toBe(rest);

        expect(
          Arr.filter(others, (part) => part > 0).length
        ).toBeGreaterThanOrEqual(
          receiving.length > rest ? 0 : receiving.length
        );
      })
  );

  it.each([
    { after: [20, 80, 0], before: [10, 90, 0], weight: 20 },
    { after: [20, 53, 27], before: [10, 60, 30], weight: 20 },
    { after: [20, 40, 40], before: [100, 0, 0], weight: 20 },
    { after: [99, 0.5, 0.5], before: [98, 1, 1], weight: 99 },
    { after: [12.5, 52.5, 35], before: [0, 60, 40], weight: 12.5 },
    { after: [50, 49.9, 0.1], before: [0.1, 99.8, 0.1], weight: 50 },
  ])(
    "divides the rest like before: $before becomes $after",
    ({ after, before, weight }) => {
      const split = splitOf(Arr.map(before, (part) => part * 1000));

      expect(
        inPercent(
          weightsOf(withWeight(split, { variant: "0", weight: weight * 1000 }))
        )
      ).toStrictEqual(after);
    }
  );
});
