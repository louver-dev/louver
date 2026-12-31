import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

/**
 * The call that keeps a page current. The Louver app serves it at `/louver/live`, one call per request.
 *
 * `live.watch` sends only versions of the project: ask for what the page shows after each. The stream fails with `Unauthorized` when the session is over. It ends after 5 minutes at the latest: call it again.
 */
export const LiveRpcs = RpcGroup.make(
  Rpc.make("watch", {
    error: Schema.Union([ProjectNotFound, Unauthorized]),
    payload: { projectId: ProjectIdSchema },
    stream: true,
    success: ProjectNewsSchema,
  })
)
  .prefix("live.")
  .middleware(Authenticated);
