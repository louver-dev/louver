import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";

/** The weights of a distribution add up to this, so a percent has three decimals. */
export const wholeWeight = 100_000;

/** The weight of one percent. */
export const percent = 1000;

type Split = Extract<Serve, { readonly type: "rollout" }>["split"];

/** The weight of every variant. The variants of a distribution keep their order, because the order decides who gets what. */
export const weightsOf = (serve: Serve, variants: readonly string[]) => {
  const split =
    serve.type === "variant"
      ? Arr.map(variants, (variant) => ({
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

/** Serves one variant to everybody instead of a distribution with 100 %, and leaves out who gets 0 %. */
export const withoutEmptyShares = (serve: Serve) => {
  if (serve.type === "variant") {
    return serve;
  }

  const split = Arr.filter(serve.split, ({ weight }) => weight > 0);

  const next: Serve = Arr.head(split).pipe(
    Option.filter(({ weight }) => weight === wholeWeight),
    Option.match({
      onNone: () => ({ ...serve, split }),
      onSome: ({ variant }) => ({ type: "variant" as const, variant }),
    })
  );

  return next;
};

const kindOf = (serve: Serve) =>
  serve.type === "rollout" ? serve.kind : "user";

/**
 * Gives a variant this weight. The others divide the rest like before, in whole percents as far
 * as possible. A variant with 0 % keeps 0 %, unless no other one can take the rest.
 */
export const withWeight = (
  serve: Serve,
  options: {
    readonly variant: string;
    readonly variants: readonly string[];
    readonly weight: number;
  }
) => {
  const { variant, variants, weight } = options;
  const current = weightsOf(serve, variants);
  const others = Arr.filter(current, (part) => part.variant !== variant);
  const sum = Num.sumAll(Arr.map(others, (part) => part.weight));

  const receivers =
    sum === 0
      ? Arr.map(others, (part) => ({ ...part, weight: 1 }))
      : Arr.filter(others, (part) => part.weight > 0);

  const rest = wholeWeight - weight;
  const total = sum === 0 ? others.length : sum;

  const [, divided] = Arr.mapAccum(receivers, rest, (left, part, index) => {
    const share = Num.round((part.weight / total) * (rest / percent), 0);

    const taken =
      index === receivers.length - 1 ? left : Math.min(left, share * percent);

    return [left - taken, { variant: part.variant, weight: taken }];
  });

  const next = [...divided, { variant, weight }];

  return {
    kind: kindOf(serve),
    split: Arr.map(current, (part) => ({
      variant: part.variant,
      weight: Fn.pipe(
        Arr.findFirst(next, (other) => other.variant === part.variant),
        Option.match({ onNone: () => 0, onSome: (found) => found.weight })
      ),
    })),
    type: "rollout",
  } satisfies Serve;
};
