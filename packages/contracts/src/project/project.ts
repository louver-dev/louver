import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "../id.ts";
import { EntityKeySchema } from "../key.ts";
import { NameSchema } from "../text.ts";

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
