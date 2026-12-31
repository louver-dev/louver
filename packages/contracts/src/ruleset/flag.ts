import type { Flag, FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { findRepeats } from "#contracts/internal/repeats.ts";
import { KeySchema } from "#contracts/key.ts";

import { ConditionSchema } from "./condition.ts";
import { ScalarSchema } from "./context.ts";
import { KeyListSchema } from "./segment.ts";
import { ServeSchema } from "./serve.ts";

const hasUniqueRules = Schema.makeFilter<Pick<FlagConfig, "rules">>(
  ({ rules }) =>
    findRepeats(
      Arr.map(rules, ({ id }, index) => ({
        id,
        issue: `rule "${id}" already exists`,
        path: ["rules", index, "id"],
      }))
    )
);

const hasUniqueTargets = Schema.makeFilter<Pick<FlagConfig, "targets">>(
  ({ targets }) =>
    findRepeats(
      Arr.flatMap(targets, ({ keys, kind }, target) =>
        Arr.map(keys, (key, index) => ({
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
    Arr.map(variants, ({ id }, index) => ({
      id,
      issue: `variant "${id}" already exists`,
      path: [index, "id"],
    }))
  )
);

const maxLevels = 32;

const PrimitiveSchema = Schema.NullOr(ScalarSchema);

const isShallow = Schema.is(
  Arr.reduce<number, Schema.Schema<Schema.Json>>(
    Arr.range(1, maxLevels),
    PrimitiveSchema,
    (inner) =>
      Schema.Union([
        PrimitiveSchema,
        Schema.Array(inner),
        Schema.Record(Schema.String, inner),
      ])
  )
);

const hasShallowValues = Schema.makeFilter<Flag["variants"]>((variants) =>
  Arr.flatMap(variants, ({ value }, index) =>
    isShallow(value)
      ? []
      : [
          {
            issue: `the value has more than ${maxLevels} levels of objects and arrays`,
            path: [index, "value"],
          },
        ]
  )
);

const variantsServed = (serve: Serve, path: readonly PropertyKey[]) =>
  serve.type === "variant"
    ? [{ path: [...path, "variant"], variant: serve.variant }]
    : Arr.map(serve.split, ({ variant }, index) => ({
        path: [...path, "split", index, "variant"],
        variant,
      }));

export const VariantsSchema = Schema.NonEmptyArray(VariantSchema).check(
  hasUniqueIds,
  hasShallowValues
);

export const findVariantUses = (config: FlagConfig) => [
  { path: ["offVariant"], variant: config.offVariant },
  ...Arr.map(config.targets, ({ variant }, index) => ({
    path: ["targets", index, "variant"],
    variant,
  })),
  ...Arr.flatMap(config.rules, ({ serve }, index) =>
    variantsServed(serve, ["rules", index, "serve"])
  ),
  ...variantsServed(config.fallthrough, ["fallthrough"]),
];

/** The keys of the segments that the rules ask for, each once. The rules can also be unfinished. */
export const segmentsIn = ({
  rules,
}:
  | Pick<FlagConfig, "rules">
  | {
      readonly rules: readonly {
        readonly conditions: readonly (
          | { readonly segment: string; readonly type: "segment" }
          | { readonly type: "attribute" }
        )[];
      }[];
    }) =>
  Arr.dedupe(
    Arr.flatMap(rules, ({ conditions }) =>
      Arr.flatMap(conditions, (condition) =>
        condition.type === "segment" ? [condition.segment] : []
      )
    )
  );

const servesKnownVariants = Schema.makeFilter<Flag>((flag) => {
  const known = new Set(Arr.map(flag.variants, ({ id }) => id));

  return Arr.flatMap(findVariantUses(flag), ({ path, variant }) =>
    known.has(variant)
      ? []
      : [{ issue: `variant "${variant}" does not exist`, path }]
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
