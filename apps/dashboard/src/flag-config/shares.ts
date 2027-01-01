import type { Serve } from "@louver/core/ruleset/serve";
import { wholeWeight } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

import { percent } from "#dashboard/domain/share.ts";

/** The weight of every variant in a distribution. */
export type Split = Extract<Serve, { readonly type: "rollout" }>["split"];

/** The variants that somebody gets. */
export const served = (split: Split) =>
  Arr.filter(split, ({ weight }) => weight > 0);

/** Whether two distributions give everybody the same. A variant with 0 % makes no difference. */
export const isSameSplit = (left: Split, right: Split) =>
  Equal.equals(served(left), served(right));

const tenthOfAPercent = 100;
const hundredthOfAPercent = 10;
const roundSteps = [percent, tenthOfAPercent, hundredthOfAPercent, 1];

/** The weight of every variant. The variants of a distribution keep their order, because the order decides who gets what. */
export const weightsOf = (serve: Serve, variants: readonly string[]) => {
  const split =
    serve.type === "variant"
      ? Arr.map(Arr.union(variants, [serve.variant]), (variant) => ({
          variant,
          weight: variant === serve.variant ? wholeWeight : 0,
        }))
      : serve.split;

  const known = Arr.map(split, ({ variant }) => variant);

  return [
    ...split,
    ...Arr.map(Arr.difference(variants, known), (variant) => ({
      variant,
      weight: 0,
    })),
  ] satisfies Split;
};

interface Receiver {
  readonly least: number;
  readonly most: number;
  readonly weight: number;
}

const apportion = (receivers: readonly Receiver[], amount: number) => {
  const total = Num.sumAll(Arr.map(receivers, ({ weight }) => weight));

  const parts = Arr.map(receivers, ({ least, most, weight }, index) => {
    const exact = (weight * amount) / total;
    const whole = Math.max(Math.floor(exact), least);

    return { index, whole, canGrow: whole < most, missing: exact - whole };
  });

  const left = amount - Num.sumAll(Arr.map(parts, ({ whole }) => whole));

  const roundedUp = Fn.pipe(
    Arr.filter(parts, ({ canGrow }) => canGrow),
    Arr.sortWith(({ missing }) => missing, Order.flip(Order.Number)),
    Arr.take(left),
    Arr.map(({ index }) => index)
  );

  return Arr.map(parts, ({ index, whole }) =>
    Arr.contains(roundedUp, index) ? whole + 1 : whole
  );
};

const divideInSteps = (
  weights: readonly number[],
  rest: number,
  step: number
) => {
  const isLess = rest < Num.sumAll(weights);

  const receivers = Arr.map(weights, (weight) => ({
    least: isLess ? 0 : Math.ceil(weight / step),
    most: isLess ? Math.floor(weight / step) : Number.POSITIVE_INFINITY,
    weight,
  }));

  return Arr.map(apportion(receivers, rest / step), (part) => part * step);
};

const divideTinyRest = (weights: readonly number[], rest: number) => {
  const least = rest >= weights.length ? 1 : 0;

  const receivers = Arr.map(weights, (weight) => ({
    least: 0,
    most: Number.POSITIVE_INFINITY,
    weight: weight - least,
  }));

  return Arr.map(
    apportion(receivers, rest - least * weights.length),
    (part) => part + least
  );
};

const divide = (weights: readonly number[], rest: number) =>
  Fn.pipe(
    Arr.filter(roundSteps, (step) => rest % step === 0),
    Arr.map((step) => divideInSteps(weights, rest, step)),
    Arr.findFirst(
      (parts) =>
        Num.sumAll(parts) === rest && Arr.every(parts, (part) => part > 0)
    ),
    Option.getOrElse(() => divideTinyRest(weights, rest))
  );

/**
 * Gives a variant this weight. The others divide the rest like before. If the weight goes up, no
 * other one grows, and if it goes down, no other one shrinks. So the users of a variant keep it when
 * its weight goes up, and nobody new gets it when its weight goes down. The others get whole
 * percents, or few decimals, if that is close to their part of the rest and keeps to this rule.
 *
 * No variant loses its whole share while there is enough left for all. A variant with 0 % keeps
 * 0 %, unless no other one can take the rest. The only variant of a flag keeps everything.
 */
export const withWeight = (
  split: Split,
  { variant, weight }: Split[number]
) => {
  const others = Arr.filter(split, (part) => part.variant !== variant);
  const taking = Arr.filter(others, (part) => part.weight > 0);
  const receivers = Arr.isReadonlyArrayEmpty(taking) ? others : taking;

  if (Arr.isReadonlyArrayEmpty(receivers)) {
    return split;
  }

  const shares = divide(
    Arr.map(receivers, (part) => Math.max(part.weight, 1)),
    wholeWeight - weight
  );

  const next = [
    { variant, weight },
    ...Arr.zipWith(receivers, shares, (part, share) => ({
      variant: part.variant,
      weight: share,
    })),
  ];

  return Arr.map(split, (part) =>
    Arr.findFirst(next, (other) => other.variant === part.variant).pipe(
      Option.getOrElse(() => part)
    )
  );
};
