import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as RpcMiddleware from "effect/rpc/RpcMiddleware";

import type { CurrentUser } from "./current-user.ts";

/** Requires a signed-in user. The handlers read the user from `CurrentUser`. The layer is `AuthenticatedLayer` from `@louver/auth/rpc`. */
export class Authenticated extends RpcMiddleware.Service<
  Authenticated,
  { provides: CurrentUser }
>()("@louver/rpc/authenticated", { error: Unauthorized }) {}
