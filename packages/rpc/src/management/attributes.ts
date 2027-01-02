import { ProjectIdSchema } from "@louver/contracts/id";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { KnownAttributesSchema } from "@louver/contracts/sdk/known-attributes";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

export const attributes = RpcGroup.make(
  Rpc.make("list", {
    error: ProjectNotFound,
    payload: { projectId: ProjectIdSchema },
    success: KnownAttributesSchema,
  })
).prefix("attributes.");
