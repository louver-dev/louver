import * as Schema from "effect/Schema";

export const ProjectRoleSchema = Schema.Literals(["viewer", "editor", "admin"]);

/** The role of a user in one project. A viewer reads. An editor also changes flags and segments. An admin also changes environments, SDK keys, members, and what environments for admins serve. */
export type ProjectRole = typeof ProjectRoleSchema.Type;

/** The user can see the project but needs a higher role. An owner can do everything in all projects. */
export class Forbidden extends Schema.TaggedError<
  Forbidden,
  { readonly brand: unique symbol }
>()("Forbidden", {
  needs: Schema.Literals([...ProjectRoleSchema.literals, "owner"]),
}) {}
