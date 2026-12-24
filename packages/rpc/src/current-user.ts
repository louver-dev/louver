import type { UserSchema } from "@louver/contracts/user/user";
import * as Context from "effect/Context";

export class CurrentUser extends Context.Service<
  CurrentUser,
  typeof UserSchema.Type
>()("@louver/rpc/current-user/CurrentUser") {}
