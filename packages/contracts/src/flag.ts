import type { Flag, FlagConfig } from "@louver/core/flag";
import type { Serve } from "@louver/core/serve";
import { Schema } from "effect";

import { ConditionSchema } from "#contracts/condition.ts";
import { KeySchema } from "#contracts/key.ts";
import { modelSchema } from "#contracts/model.ts";
import { findRepeats } from "#contracts/repeats.ts";
import { KeyListSchema } from "#contracts/segment.ts";
import { ServeSchema } from "#contracts/serve.ts";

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
          issue: `${kind} "${key}" already has a target`,
          path: ["targets", target, "keys", index],
        }))
      )
    )
);

const hasUniqueVariants = Schema.makeFilter<Pick<Flag, "variants">>(
  ({ variants }) =>
    findRepeats(
      variants.map(({ id }, index) => ({
        id,
        issue: `variant "${id}" already exists`,
        path: ["variants", index, "id"],
      }))
    )
);

const variantsServed = (serve: Serve, path: readonly PropertyKey[]) =>
  serve.type === "variant"
    ? [{ path: [...path, "variant"], variant: serve.variant }]
    : serve.split.map(({ variant }, index) => ({
        path: [...path, "split", index, "variant"],
        variant,
      }));

const servesKnownVariants = Schema.makeFilter<Flag>((flag) => {
  const known = new Set(flag.variants.map(({ id }) => id));

  return [
    { path: ["offVariant"], variant: flag.offVariant },
    ...flag.targets.map(({ variant }, index) => ({
      path: ["targets", index, "variant"],
      variant,
    })),
    ...flag.rules.flatMap(({ serve }, index) =>
      variantsServed(serve, ["rules", index, "serve"])
    ),
    ...variantsServed(flag.fallthrough, ["fallthrough"]),
  ].flatMap(({ path, variant }) =>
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
    variants: Schema.Array(
      Schema.Struct({ id: KeySchema, value: Schema.Json })
    ).check(Schema.isMinLength(1)),
  }).check(
    hasUniqueRules,
    hasUniqueTargets,
    hasUniqueVariants,
    servesKnownVariants
  )
);
