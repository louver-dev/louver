import { Schema } from "effect";

import { ProjectRoleSchema } from "#contracts/access.ts";
import { ProjectIdSchema } from "#contracts/id.ts";
import { UserIdSchema } from "#contracts/users/user.ts";

export const MemberRefSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  userId: UserIdSchema,
});

export const MemberSchema = Schema.Struct({
  ...MemberRefSchema.fields,
  role: ProjectRoleSchema,
});

export class MemberNotFound extends Schema.TaggedError<
  MemberNotFound,
  { readonly brand: unique symbol }
>()("MemberNotFound", { userId: UserIdSchema }) {}
