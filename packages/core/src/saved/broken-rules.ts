import { inside } from "#core/check/check.ts";
import type { Serve } from "#core/ruleset/serve.ts";
import { wholeWeight } from "#core/ruleset/serve.ts";

import type { SavedFlag, SavedFlags } from "./flags.ts";

const findRepeats = (
  entries: readonly { readonly at: string; readonly id: string }[],
  problem: (id: string) => string
) => {
  const seen = new Set<string>();

  return entries.flatMap(({ at, id }) => {
    const isRepeat = seen.has(id);

    seen.add(id);

    return isRepeat ? [{ at, problem: problem(id) }] : [];
  });
};

const servedVariants = (serve: Serve, at: string) =>
  serve.type === "variant"
    ? [{ at: `${at}.variant`, id: serve.variant }]
    : serve.split.map(({ variant }, index) => ({
        at: `${at}.split[${index}].variant`,
        id: variant,
      }));

const problemsOfServe = (serve: Serve, at: string) => {
  if (serve.type === "variant") {
    return [];
  }

  const total = serve.split.reduce((sum, { weight }) => sum + weight, 0);

  const repeats = findRepeats(
    servedVariants(serve, at),
    (id) => `variant "${id}" is already in this rollout`
  );

  return total === wholeWeight
    ? repeats
    : [
        {
          at: `${at}.split`,
          problem: `has weights that add up to ${total}, not ${wholeWeight}`,
        },
        ...repeats,
      ];
};

const servesOf = ({
  fallthrough,
  rules,
}: Pick<SavedFlag, "fallthrough" | "rules">) => [
  ...rules.map(({ serve }, index) => ({ at: `rules[${index}].serve`, serve })),
  { at: "fallthrough", serve: fallthrough },
];

/** Finds every place in a flag that names a variant. */
export const findVariantUses = (
  flag: Pick<SavedFlag, "fallthrough" | "offVariant" | "rules" | "targets">
) => [
  { at: "offVariant", id: flag.offVariant },
  ...flag.targets.map(({ variant }, index) => ({
    at: `targets[${index}].variant`,
    id: variant,
  })),
  ...servesOf(flag).flatMap(({ at, serve }) => servedVariants(serve, at)),
];

const problemsOfFlag = (flag: SavedFlag, segments: SavedFlags["segments"]) => {
  const { rules, tags, targets, variants } = flag;
  const known = new Set(variants.map(({ id }) => id));

  const missingVariants = findVariantUses(flag).flatMap(({ at, id }) =>
    known.has(id) ? [] : [{ at, problem: `variant "${id}" does not exist` }]
  );

  const missingSegments = rules.flatMap(({ conditions }, rule) =>
    conditions.flatMap((condition, index) =>
      condition.type === "attribute" ||
      Object.hasOwn(segments, condition.segment)
        ? []
        : [
            {
              at: `rules[${rule}].conditions[${index}].segment`,
              problem: `segment "${condition.segment}" does not exist`,
            },
          ]
    )
  );

  return [
    ...findRepeats(
      variants.map(({ id }, index) => ({ at: `variants[${index}].id`, id })),
      (id) => `variant "${id}" already exists`
    ),
    ...findRepeats(
      rules.map(({ id }, index) => ({ at: `rules[${index}].id`, id })),
      () => "is the id of an earlier rule too"
    ),
    ...findRepeats(
      tags.map((id, index) => ({ at: `tags[${index}]`, id })),
      () => "is there twice"
    ),
    ...findRepeats(
      targets.flatMap(({ keys, kind }, target) =>
        keys.map((key, index) => ({
          at: `targets[${target}].keys[${index}]`,
          id: `${kind}:${key}`,
        }))
      ),
      () => "already has an exception"
    ),
    ...servesOf(flag).flatMap(({ at, serve }) => problemsOfServe(serve, at)),
    ...missingVariants,
    ...missingSegments,
  ];
};

/** Finds what does not fit together, such as a rule that serves a variant that does not exist. */
export const findBrokenRules = ({
  flags,
  segments,
}: Pick<SavedFlags, "flags" | "segments">) =>
  Object.entries(flags).flatMap(([key, flag]) =>
    problemsOfFlag(flag, segments).map(({ at, problem }) => ({
      at: inside(inside("flags", key), at),
      problem,
    }))
  );
