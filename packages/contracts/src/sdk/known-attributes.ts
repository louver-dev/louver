import * as Schema from "effect/Schema";

import { AttributeTypeSchema } from "#contracts/sdk/contexts.ts";

/** What the apps of a project say about an attribute of a `kind`, such as the `plan` of a `user`. If they disagree, it has everything that one of them says: each of the `types`, and each of the `values` that an app lists. */
export const KnownAttributeSchema = Schema.Struct({
  attribute: Schema.String,
  kind: Schema.String,
  types: Schema.Array(AttributeTypeSchema),
  values: Schema.Array(Schema.String),
});

/** All attributes that the apps of a project describe. `version` names the state of the project that the answer is from. */
export const KnownAttributesSchema = Schema.Struct({
  attributes: Schema.Array(KnownAttributeSchema),
  version: Schema.String,
});
