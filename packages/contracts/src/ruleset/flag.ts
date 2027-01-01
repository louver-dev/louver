import type { Flag, FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { findRepeats } from "#contracts/internal/repeats.ts";
import { KeySchema } from "#contracts/key.ts";
import { StoredTextSchema, isStorable } from "#contracts/text/text.ts";

import { ConditionSchema } from "./condition.ts";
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

const isStorableText = Schema.is(Schema.String.check(isStorable));

const isList = (value: Schema.Json): value is Schema.JsonArray =>
  Arr.isArray(value);

const problemOfJson: (
  value: Schema.Json,
  levels: number
) => Option.Option<string> = (value, levels) => {
  if (Predicate.isString(value)) {
    return isStorableText(value)
      ? Option.none()
      : Option.some(
          "NUL characters and broken Unicode are not allowed in a value"
        );
  }

  if (
    value === null ||
    Predicate.isNumber(value) ||
    Predicate.isBoolean(value)
  ) {
    return Option.none();
  }

  if (levels === 0) {
    return Option.some(
      `the value has more than ${maxLevels} levels of objects and arrays`
    );
  }

  const parts = isList(value) ? value : Arr.flatten(Record.toEntries(value));

  return Option.firstSomeOf(
    Arr.map(parts, (part) => problemOfJson(part, levels - 1))
  );
};

/** The value of a variant. It has at most 32 levels of objects and arrays, and its texts cannot have NUL characters or broken Unicode. */
export const StoredJsonSchema = Schema.Json.check(
  Schema.makeFilter<Schema.Json>((value) =>
    Option.getOrElse(problemOfJson(value, maxLevels), () => true)
  )
);

const VariantSchema = Schema.Struct({
  id: KeySchema,
  value: StoredJsonSchema,
});

const variantsServed = (serve: Serve, path: readonly PropertyKey[]) =>
  serve.type === "variant"
    ? [{ path: [...path, "variant"], variant: serve.variant }]
    : Arr.map(serve.split, ({ variant }, index) => ({
        path: [...path, "split", index, "variant"],
        variant,
      }));

export const VariantsSchema =
  Schema.NonEmptyArray(VariantSchema).check(hasUniqueIds);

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
        id: StoredTextSchema,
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
    salt: StoredTextSchema,
    variants: Schema.Array(VariantSchema).check(
      Schema.isMinLength(1),
      hasUniqueIds
    ),
  }).check(hasUniqueRules, hasUniqueTargets, servesKnownVariants)
);
