import * as Schema from "effect/Schema";

import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "#contracts/id.ts";
import { EntityKeySchema, KeySchema } from "#contracts/key.ts";
import { VariantsSchema } from "#contracts/model/flag.ts";
import { DescriptionSchema, NameSchema } from "#contracts/text.ts";

export const FlagRefSchema = Schema.Struct({
  flagId: FlagIdSchema,
  projectId: ProjectIdSchema,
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

export class FlagNotFound extends Schema.TaggedError<
  FlagNotFound,
  { readonly brand: unique symbol }
>()("FlagNotFound", { flagId: FlagIdSchema }) {}

export class VariantInUse extends Schema.TaggedError<
  VariantInUse,
  { readonly brand: unique symbol }
>()("VariantInUse", {
  uses: Schema.Array(
    Schema.Struct({ environmentId: EnvironmentIdSchema, variant: KeySchema })
  ),
}) {}
