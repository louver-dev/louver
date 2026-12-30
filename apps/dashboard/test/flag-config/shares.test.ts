import { describe, expect, it } from "@effect/vitest";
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

const splitOf = (weights: readonly number[]) =>
  Arr.map(weights, (weight, index) => ({ variant: `${index}`, weight }));

const weightsOf = (split: Split) => Arr.map(split, ({ weight }) => weight);

const inPercent = (weights: readonly number[]) =>
  Arr.map(weights, (part) => part / 1000);

describe(withWeight, () => {
  it.effect.prop(
    "gives the variant its weight, and the others the whole rest without losing one",
    {
      cuts: Schema.Array(WeightSchema).check(Schema.isMaxLength(5)),
      weight: WeightSchema,
    },
    ({ cuts, weight }) =>
      Effect.sync(() => {
        const ends = [0, ...Arr.sort(cuts, Order.Number), whole];

        const before = Arr.zipWith(
          Arr.drop(ends, 1),
          ends,
          (end, start) => end - start
        );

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
