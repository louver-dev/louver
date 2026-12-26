import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ProjectIdSchema } from "../id.ts";
import { findRepeats } from "../internal/repeats.ts";
import { InvalidConfig } from "../invalid-input.ts";
import { EntityKeySchema } from "../key.ts";
import { NameSchema } from "../text.ts";
import { EnvironmentSchema, comparableName } from "./environment.ts";

export const ProjectSchema = Schema.Struct({
  id: ProjectIdSchema,
  key: EntityKeySchema,
  name: NameSchema,
  createdAt: Schema.Date,
});

const FirstEnvironmentsSchema = Schema.Array(
  Schema.Struct(Struct.pick(EnvironmentSchema.fields, ["key", "name"]))
);

const hasUniqueEnvironments = Schema.makeFilter<{
  readonly environments?: typeof FirstEnvironmentsSchema.Type;
}>(({ environments = [] }) => [
  ...findRepeats(
    Arr.map(environments, ({ key }, index) => ({
      id: key,
      issue: `environment "${key}" already exists`,
      path: ["environments", index, "key"],
    }))
  ),
  ...findRepeats(
    Arr.map(environments, ({ name }, index) => ({
      id: comparableName(name),
      issue: "another environment already has this name",
      path: ["environments", index, "name"],
    }))
  ),
]);

/** A project to create. `environments` are created with it, in this order. */
export const NewProjectSchema = Schema.Struct({
  ...Struct.pick(ProjectSchema.fields, ["key", "name"]),
  environments: Schema.optionalKey(FirstEnvironmentsSchema),
}).check(hasUniqueEnvironments);

export class ProjectNotFound extends Schema.TaggedError<
  ProjectNotFound,
  { readonly brand: unique symbol }
>()("ProjectNotFound", { projectId: ProjectIdSchema }) {}

/** The new project is not valid, for example because two environments have the same key or the same name. Each issue has a message and the path of the field. */
export class InvalidProject extends Schema.TaggedError<
  InvalidProject,
  { readonly brand: unique symbol }
>()("InvalidProject", { issues: InvalidConfig.fields.issues }) {}
