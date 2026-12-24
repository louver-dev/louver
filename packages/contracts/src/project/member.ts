import * as Schema from "effect/Schema";

import { ProjectIdSchema } from "../id.ts";
import { UserIdSchema } from "../user/user.ts";
import { ProjectRoleSchema } from "./access.ts";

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
