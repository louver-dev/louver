import { LiveFlagsSchema, LivePartsSchema } from "@louver/contracts/flag/live";
import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

/** The calls that keep a page current. The Louver app serves them at `/louver/live`, one call per request. A stream fails with `Unauthorized` when the session is over. It ends after 5 minutes at the latest: call it again. Without `parts`, you get the flags. */
export const LiveRpcs = RpcGroup.make(
  Rpc.make("watch", {
    error: Schema.Union([ProjectNotFound, Unauthorized]),
    payload: {
      parts: Schema.optionalKey(LivePartsSchema),
      projectId: ProjectIdSchema,
    },
    stream: true,
    success: LiveFlagsSchema,
  })
)
  .prefix("flags.")
  .middleware(Authenticated);
