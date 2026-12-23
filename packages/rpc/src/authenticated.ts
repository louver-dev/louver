import { Unauthorized } from "@louver/contracts/unauthorized";
import { RpcMiddleware } from "effect/rpc";

import type { CurrentUser } from "#rpc/current-user.ts";

/** Make its layer with `authenticatedBy` of `@louver/server`, which also limits the user to the own roles. */
export class Authenticated extends RpcMiddleware.Service<
  Authenticated,
  { provides: CurrentUser }
>()("@louver/rpc/authenticated", { error: Unauthorized }) {}
