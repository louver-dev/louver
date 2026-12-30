import {
  LiveFlagsSchema,
  LiveSnapshotSchema,
} from "@louver/contracts/flag/live";
import {
  ForgottenSchema,
  LiveListSchema,
  LivePartsSchema,
} from "@louver/contracts/flag/live-parts";
import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { Authenticated } from "./authenticated.ts";

/**
 * The calls that keep a page current. The Louver app serves them at `/louver/live`, one call per request.
 *
 * Load each list with `flags.snapshot` first, which the server can compress. Then give its version to `flags.watch`. If the server cannot tell the changes since the version of a part, the stream sends `Forgotten`: load the snapshot of that part again. For a part without a version, it sends the snapshot itself, uncompressed. For the part `project`, it sends only versions: ask for what the page shows after each. A stream fails with `Unauthorized` when the session is over. It ends after 5 minutes at the latest: call it again. Without `parts`, you get the flags.
 */
export const LiveRpcs = RpcGroup.make(
  Rpc.make("snapshot", {
    error: Schema.Union([ProjectNotFound, Unauthorized]),
    payload: { part: LiveListSchema, projectId: ProjectIdSchema },
    success: LiveSnapshotSchema,
  }),
  Rpc.make("watch", {
    error: Schema.Union([ProjectNotFound, Unauthorized]),
    payload: {
      parts: Schema.optionalKey(LivePartsSchema),
      projectId: ProjectIdSchema,
    },
    stream: true,
    success: Schema.Union([LiveFlagsSchema, ForgottenSchema]),
  })
)
  .prefix("flags.")
  .middleware(Authenticated);
