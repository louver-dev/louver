import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { ListPageSchema } from "#contracts/list/answer.ts";
import { ProjectRoleSchema } from "#contracts/project/access.ts";
import { ProjectSchema } from "#contracts/project/project.ts";
import { UserSchema } from "#contracts/user/user.ts";

/** A role of a user, and the name of the project where they have it. */
export const RoleInProjectSchema = Schema.Struct({
  project: ProjectSchema.fields.name,
  role: ProjectRoleSchema,
});

/** A user as the list for owners shows them. `canSignIn` is false for somebody who is invited and has not set a password yet. */
export const UserRowSchema = Schema.Struct({
  ...UserSchema.fields,
  canSignIn: Schema.Boolean,
  /** How many more roles the user has than `roles`. */
  moreRoles: Schema.Natural,
  /** The strongest roles of the user. An owner has none here, because they can do everything. */
  roles: Schema.Array(RoleInProjectSchema),
});

/** The first rows of the list of all users. */
export const UserPageSchema = Schema.TaggedStruct("Page", {
  ...ListPageSchema.fields,
  /** The only owner who can sign in, also if the search does not find them. It is missing while there are others. */
  lastOwner: UserSchema.mapFields(Struct.pick(["id", "name"])).pipe(
    Schema.OptionFromOptionalKey
  ),
  rows: Schema.Array(UserRowSchema),
});
