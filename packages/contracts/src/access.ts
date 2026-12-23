import { Schema } from "effect";

export const ProjectRoleSchema = Schema.Literals(["viewer", "editor", "admin"]);

/** What someone may do in a project. A viewer reads. An editor also changes flags. An admin also changes environments, SDK keys and members, and what an environment for admins only serves. */
export type ProjectRole = typeof ProjectRoleSchema.Type;

/** The caller sees the project, but needs a higher role. An owner may do everything in every project. */
export class Forbidden extends Schema.TaggedError<
  Forbidden,
  { readonly brand: unique symbol }
>()("Forbidden", {
  needs: Schema.Literals([...ProjectRoleSchema.literals, "owner"]),
}) {}
