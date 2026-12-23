import type { Flag, FlagConfig } from "@louver/core/flag";
import type { Serve } from "@louver/core/serve";
import * as Schema from "effect/Schema";

import { KeySchema } from "#contracts/key.ts";
import { ConditionSchema } from "#contracts/model/condition.ts";
import { modelSchema } from "#contracts/model/model-schema.ts";
import { findRepeats } from "#contracts/model/repeats.ts";
import { KeyListSchema } from "#contracts/model/segment.ts";
import { ServeSchema } from "#contracts/model/serve.ts";

const hasUniqueRules = Schema.makeFilter<Pick<FlagConfig, "rules">>(
  ({ rules }) =>
    findRepeats(
      rules.map(({ id }, index) => ({
        id,
        issue: `rule "${id}" already exists`,
        path: ["rules", index, "id"],
      }))
    )
);

const hasUniqueTargets = Schema.makeFilter<Pick<FlagConfig, "targets">>(
  ({ targets }) =>
    findRepeats(
      targets.flatMap(({ keys, kind }, target) =>
        keys.map((key, index) => ({
          id: `${kind}:${key}`,
          issue: `this ${kind} already has a target`,
          path: ["targets", target, "keys", index],
        }))
      )
    )
);

const VariantSchema = Schema.Struct({ id: KeySchema, value: Schema.Json });

const hasUniqueIds = Schema.makeFilter<Flag["variants"]>((variants) =>
  findRepeats(
    variants.map(({ id }, index) => ({
      id,
      issue: `variant "${id}" already exists`,
      path: [index, "id"],
    }))
  )
);

const maxLevels = 32;

const isPrimitive = Schema.is(
  Schema.Union([Schema.Null, Schema.Boolean, Schema.Finite, Schema.String])
);

const hasAtMost = (levels: number, value: Schema.Json): boolean =>
  isPrimitive(value) ||
  (levels > 0 &&
    Object.values<Schema.Json>(value).every((inner) =>
      hasAtMost(levels - 1, inner)
    ));

const hasShallowValues = Schema.makeFilter<Flag["variants"]>((variants) =>
  variants.flatMap(({ value }, index) =>
    hasAtMost(maxLevels, value)
      ? []
      : {
          issue: `the value has more than ${maxLevels} levels of objects and arrays`,
          path: [index, "value"],
        }
  )
);

const variantsServed = (serve: Serve, path: readonly PropertyKey[]) =>
  serve.type === "variant"
    ? [{ path: [...path, "variant"], variant: serve.variant }]
    : serve.split.map(({ variant }, index) => ({
        path: [...path, "split", index, "variant"],
        variant,
      }));

export const VariantsSchema = Schema.NonEmptyArray(VariantSchema).check(
  hasUniqueIds,
  hasShallowValues
);

export const findVariantUses = (config: FlagConfig) => [
  { path: ["offVariant"], variant: config.offVariant },
  ...config.targets.map(({ variant }, index) => ({
    path: ["targets", index, "variant"],
    variant,
  })),
  ...config.rules.flatMap(({ serve }, index) =>
    variantsServed(serve, ["rules", index, "serve"])
  ),
  ...variantsServed(config.fallthrough, ["fallthrough"]),
];

const servesKnownVariants = Schema.makeFilter<Flag>((flag) => {
  const known = new Set(flag.variants.map(({ id }) => id));

  return findVariantUses(flag).flatMap(({ path, variant }) =>
    known.has(variant)
      ? []
      : { issue: `variant "${variant}" does not exist`, path }
  );
});

export const FlagConfigSchema = modelSchema<FlagConfig>()(
  Schema.Struct({
    on: Schema.Boolean,
    offVariant: KeySchema,
    targets: Schema.Array(
      Schema.Struct({ ...KeyListSchema.fields, variant: KeySchema })
    ),
    rules: Schema.Array(
      Schema.Struct({
        id: Schema.NonEmptyString,
        conditions: Schema.Array(ConditionSchema),
        serve: ServeSchema,
      })
    ),
    fallthrough: ServeSchema,
  }).check(hasUniqueRules, hasUniqueTargets)
);

export const FlagSchema = modelSchema<Flag>()(
  Schema.Struct({
    ...FlagConfigSchema.fields,
    clientSide: Schema.Boolean,
    salt: Schema.NonEmptyString,
    variants: Schema.Array(VariantSchema).check(
      Schema.isMinLength(1),
      hasUniqueIds
    ),
  }).check(hasUniqueRules, hasUniqueTargets, servesKnownVariants)
);
