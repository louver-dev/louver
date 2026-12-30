import { wholeWeight } from "@louver/contracts/ruleset/serve";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

import { percent } from "#dashboard/domain/share.ts";

/** The weight of every variant in a distribution. */
export type Split = Extract<Serve, { readonly type: "rollout" }>["split"];

const tenthOfAPercent = 100;
const hundredthOfAPercent = 10;
const roundSteps = [percent, tenthOfAPercent, hundredthOfAPercent];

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

const apportion = (weights: readonly number[], amount: number) => {
  const total = Num.sumAll(weights);

  const parts = Arr.map(weights, (weight, index) => {
    const exact = (weight * amount) / total;
    const whole = Math.floor(exact);

    return { index, whole, missing: exact - whole };
  });

  const left = amount - Num.sumAll(Arr.map(parts, ({ whole }) => whole));

  const roundedUp = Fn.pipe(
    parts,
    Arr.sortWith(({ missing }) => missing, Order.flip(Order.Number)),
    Arr.take(left),
    Arr.map(({ index }) => index)
  );

  return Arr.map(parts, ({ index, whole }) =>
    Arr.contains(roundedUp, index) ? whole + 1 : whole
  );
};

const divide = (weights: readonly number[], rest: number) => {
  const least = rest >= weights.length ? 1 : 0;

  return Fn.pipe(
    Arr.filter(roundSteps, (step) => rest % step === 0),
    Arr.map((step) =>
      Arr.map(apportion(weights, rest / step), (part) => part * step)
    ),
    Arr.findFirst(Arr.every((part) => part > 0)),
    Option.getOrElse(() =>
      Arr.map(
        apportion(weights, rest - least * weights.length),
        (part) => part + least
      )
    )
  );
};

/**
 * Gives a variant this weight. The others divide the rest like before, as round as possible, and
 * nobody loses a share while there is enough left for all. A variant with 0 % keeps 0 %, unless no
 * other one can take the rest. The only variant of a flag keeps everything.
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
