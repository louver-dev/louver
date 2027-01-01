import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { EnvironmentIdSchema, ProjectIdSchema } from "#contracts/id.ts";
import { EntityKeySchema } from "#contracts/key.ts";
import { NameSchema } from "#contracts/text/text.ts";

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

/** Another environment of the project already has this name. Louver ignores case and spaces around the name when it compares them. */
export class NameTaken extends Schema.TaggedError<
  NameTaken,
  { readonly brand: unique symbol }
>()("NameTaken", {}) {}

/** Two environments of a project with the same result look the same to people. */
export const comparableName = Fn.flow(
  Str.normalize("NFC"),
  Str.trim,
  Str.toLowerCase
);
