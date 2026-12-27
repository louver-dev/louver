import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { UserSchema } from "./user.ts";

/** What every signed-in user can see of the others. */
export const OtherUserSchema = UserSchema.mapFields(
  Struct.omit(["twoFactorEnabled"])
);

/** A user in the list of all users. `canSignIn` is false for somebody who is invited and has not set a password yet. Only an owner gets `twoFactorEnabled`. */
export const ListedUserSchema = Schema.Struct({
  ...OtherUserSchema.fields,
  canSignIn: Schema.Boolean,
  twoFactorEnabled: Schema.optionalKey(Schema.Boolean),
});
