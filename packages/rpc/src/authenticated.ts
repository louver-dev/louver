import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as RpcMiddleware from "effect/rpc/RpcMiddleware";

import type { CurrentUser } from "./current-user.ts";

/** Requires a signed-in user. Create its layer with `authenticatedBy` from `@louver/server/rpc`. */
export class Authenticated extends RpcMiddleware.Service<
  Authenticated,
  { provides: CurrentUser }
>()("@louver/rpc/authenticated", { error: Unauthorized }) {}
