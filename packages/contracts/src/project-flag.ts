import { Schema } from "effect";

import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "#contracts/id.ts";
import { EntityKeySchema, KeySchema } from "#contracts/key.ts";
import { FlagConfigSchema, VariantsSchema } from "#contracts/model/flag.ts";
import { DescriptionSchema, NameSchema } from "#contracts/text.ts";

export const FlagRefSchema = Schema.Struct({
  flagId: FlagIdSchema,
  projectId: ProjectIdSchema,
});

export const FlagConfigRefSchema = Schema.Struct({
  ...FlagRefSchema.fields,
  environmentId: EnvironmentIdSchema,
});

export const DefaultVariantsSchema = Schema.Struct({
  on: KeySchema,
  off: KeySchema,
});

const flagDetails = {
  name: NameSchema,
  description: DescriptionSchema,
  clientSide: Schema.Boolean,
  variants: VariantsSchema,
  defaultVariants: DefaultVariantsSchema,
};

const hasKnownDefaults = Schema.makeFilter<{
  readonly defaultVariants: typeof DefaultVariantsSchema.Type;
  readonly variants: typeof VariantsSchema.Type;
}>(({ defaultVariants, variants }) =>
  (["on", "off"] as const).flatMap((state) =>
    variants.some(({ id }) => id === defaultVariants[state])
      ? []
      : {
          issue: `variant "${defaultVariants[state]}" does not exist`,
          path: ["defaultVariants", state],
        }
  )
);

export const FlagDetailsSchema =
  Schema.Struct(flagDetails).check(hasKnownDefaults);

export const ProjectFlagSchema = Schema.Struct({
  id: FlagIdSchema,
  projectId: ProjectIdSchema,
  key: EntityKeySchema,
  revision: Schema.Natural,
  ...flagDetails,
  createdAt: Schema.Date,
});

export const CurrentConfigSchema = Schema.Struct({
  revision: Schema.Natural,
  config: FlagConfigSchema,
});

export const FlagRevisionSchema = Schema.Struct({
  ...CurrentConfigSchema.fields,
  actorId: Schema.NullOr(Schema.String),
  createdAt: Schema.Date,
});

export class FlagNotFound extends Schema.TaggedError<
  FlagNotFound,
  { readonly brand: unique symbol }
>()("FlagNotFound", { flagId: FlagIdSchema }) {}

export class RevisionConflict extends Schema.TaggedError<
  RevisionConflict,
  { readonly brand: unique symbol }
>()("RevisionConflict", { currentRevision: Schema.Natural }) {}

export class InvalidConfig extends Schema.TaggedError<
  InvalidConfig,
  { readonly brand: unique symbol }
>()("InvalidConfig", {
  issues: Schema.Array(
    Schema.Struct({
      message: Schema.String,
      path: Schema.Array(Schema.Union([Schema.String, Schema.Natural])),
    })
  ),
}) {}

export class VariantInUse extends Schema.TaggedError<
  VariantInUse,
  { readonly brand: unique symbol }
>()("VariantInUse", {
  uses: Schema.Array(
    Schema.Struct({ environmentId: EnvironmentIdSchema, variant: KeySchema })
  ),
}) {}
