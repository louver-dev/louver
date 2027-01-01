import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ListPageSchema } from "#contracts/list/answer.ts";
import { SearchQuestionSchema } from "#contracts/list/question.ts";
import { ProjectRoleSchema } from "#contracts/project/access.ts";
import { ProjectSchema } from "#contracts/project/project.ts";
import { UserSchema } from "#contracts/user/user.ts";

/**
 * Somebody who can open a project. An owner has no `role`, because they can do everything. The
 * `user` is missing if the account of a member does not exist any more.
 */
export const MemberRowSchema = Schema.Struct({
  id: UserSchema.fields.id,
  role: Schema.OptionFromOptionalKey(ProjectRoleSchema),
  user: UserSchema.mapFields(Struct.pick(["email", "name"])).pipe(
    Schema.OptionFromOptionalKey
  ),
});

/** Somebody who can open a project. */
export type MemberRow = typeof MemberRowSchema.Type;

/** A search in the people who can open a project. */
export const MembersQuestionSchema = Schema.Struct({
  ...SearchQuestionSchema.fields,
  projectId: ProjectSchema.fields.id,
});

/** The first people who can open a project. */
export const MemberPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  /** Whether every user can open the project, so that nobody is left to add. Only people who can add somebody get it. */
  isEverybodyHere: Schema.optionalKey(Schema.Boolean),
  rows: Schema.Array(MemberRowSchema),
});
