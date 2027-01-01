import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "#contracts/id.ts";
import { UserIdSchema } from "#contracts/user/user.ts";

import { ProjectRoleSchema } from "./access.ts";

export const MemberRefSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  userId: UserIdSchema,
});

export const MemberSchema = Schema.Struct({
  ...MemberRefSchema.fields,
  role: ProjectRoleSchema,
});

/** The `role` that a user has in a project. Without one, they are no member, and see the project only because they are an owner. */
export const RoleOfUserSchema = Schema.Struct({
  role: Schema.optionalKey(ProjectRoleSchema),
  userId: UserIdSchema,
});

export class MemberNotFound extends Schema.TaggedError<
  MemberNotFound,
  { readonly brand: unique symbol }
>()("MemberNotFound", { userId: UserIdSchema }) {}

/** The person already has a `role` in the project, for example because another admin was faster. */
export class AlreadyMember extends Schema.TaggedError<
  AlreadyMember,
  { readonly brand: unique symbol }
>()("AlreadyMember", { role: ProjectRoleSchema }) {}
