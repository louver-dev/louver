import * as Schema from "effect/Schema";

import { UserIdSchema } from "./user.ts";

/** The audit log keeps the name of a user for as long as they have an account. Remove the user first. */
export class UserStillExists extends Schema.TaggedError<
  UserStillExists,
  { readonly brand: unique symbol }
>()("UserStillExists", { userId: UserIdSchema }) {}
