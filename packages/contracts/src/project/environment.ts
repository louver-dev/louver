import * as Schema from "effect/Schema";

import { EnvironmentIdSchema, ProjectIdSchema } from "../id.ts";
import { EntityKeySchema } from "../key.ts";
import { NameSchema } from "../text.ts";

export const EnvironmentRefSchema = Schema.Struct({
  environmentId: EnvironmentIdSchema,
  projectId: ProjectIdSchema,
});

export const EnvironmentSchema = Schema.Struct({
  id: EnvironmentIdSchema,
  projectId: ProjectIdSchema,
  key: EntityKeySchema,
  name: NameSchema,
  adminsOnly: Schema.Boolean,
  version: Schema.Natural,
  createdAt: Schema.Date,
});

export class EnvironmentNotFound extends Schema.TaggedError<
  EnvironmentNotFound,
  { readonly brand: unique symbol }
>()("EnvironmentNotFound", { environmentId: EnvironmentIdSchema }) {}
