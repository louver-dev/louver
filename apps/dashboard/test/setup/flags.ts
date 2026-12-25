import {
  FlagDetailsSchema,
  ProjectFlagSchema,
} from "@louver/contracts/flag/flag";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { ProjectNotFound } from "@louver/contracts/project/project";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Stream from "effect/Stream";

const { key, projectId } = ProjectFlagSchema.fields;

/** The key that another flag of the project has. */
export const takenKey = EntityKeySchema.make("new-checkout");

export const flagCalls = RpcGroup.make(
  Rpc.make("flags.create", {
    error: KeyTaken,
    payload: { ...FlagDetailsSchema.fields, key, projectId },
    success: ProjectFlagSchema,
  })
);

const liveCalls = RpcGroup.make(
  Rpc.make("flags.watch", {
    error: ProjectNotFound,
    payload: { projectId },
    stream: true,
    success: LiveFlagsSchema,
  })
);

export const flagHandlers = flagCalls.toLayer({
  "flags.create": Effect.fnUntraced(function* (flag) {
    return flag.key === takenKey
      ? yield* new KeyTaken()
      : {
          ...flag,
          createdAt: yield* DateTime.nowAsDate,
          id: FlagIdSchema.make("019c0000-0000-7000-8000-000000000101"),
          revision: 1,
        };
  }),
});

/** Sends the flags as they are at the start. */
export const liveRoute = (flags: readonly (typeof FlagOverviewSchema.Type)[]) =>
  RpcServer.layerHttp({
    group: liveCalls,
    path: "/louver/live",
    protocol: "http",
  }).pipe(
    Layer.provide([
      liveCalls.toLayer({
        "flags.watch": () =>
          Stream.succeed(LiveFlagsSchema.cases.Snapshot.make({ flags })),
      }),
      RpcSerialization.layerNdjson,
    ])
  );
