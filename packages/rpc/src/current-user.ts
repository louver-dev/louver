import type { UserSchema } from "@louver/contracts/user";
import { Context } from "effect";

export class CurrentUser extends Context.Service<
  CurrentUser,
  typeof UserSchema.Type
>()("@louver/rpc/current-user/CurrentUser") {}
