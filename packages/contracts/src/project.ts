import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "#contracts/id.ts";
import { EntityKeySchema } from "#contracts/key.ts";
import { NameSchema } from "#contracts/text.ts";

export const ProjectSchema = Schema.Struct({
  id: ProjectIdSchema,
  key: EntityKeySchema,
  name: NameSchema,
  createdAt: Schema.Date,
});

export class ProjectNotFound extends Schema.TaggedError<
  ProjectNotFound,
  { readonly brand: unique symbol }
>()("ProjectNotFound", { projectId: ProjectIdSchema }) {}
