import * as Schema from "effect/Schema";

import { UserSchema } from "./user.ts";

/** A user in the list of all users. `canSignIn` is false for somebody who is invited and has not set a password yet. */
export const ListedUserSchema = Schema.Struct({
  ...UserSchema.fields,
  canSignIn: Schema.Boolean,
});
