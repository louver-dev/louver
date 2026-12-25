import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

import { Authenticated } from "./authenticated.ts";

/** The calls that keep a page current. The Louver app serves them at `/louver/live`, one call per request. A stream ends after 5 minutes at the latest: call it again, so that Louver checks the session again. */
export const LiveRpcs = RpcGroup.make(
  Rpc.make("watch", {
    error: ProjectNotFound,
    payload: { projectId: ProjectIdSchema },
    stream: true,
    success: LiveFlagsSchema,
  })
)
  .prefix("flags.")
  .middleware(Authenticated);
