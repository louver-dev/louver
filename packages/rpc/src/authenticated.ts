import { Unauthorized } from "@louver/contracts/unauthorized";
import { RpcMiddleware } from "effect/rpc";

import type { CurrentUser } from "#rpc/current-user.ts";

/** Requires a signed-in user. Create its layer with `authenticatedBy` from `@louver/server/rpc`. */
export class Authenticated extends RpcMiddleware.Service<
  Authenticated,
  { provides: CurrentUser }
>()("@louver/rpc/authenticated", { error: Unauthorized }) {}
