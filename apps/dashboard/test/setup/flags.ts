import {
  FlagDetailsSchema,
  ProjectFlagSchema,
} from "@louver/contracts/flag/flag";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { MemberSchema } from "@louver/contracts/project/member";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { jonas, lena, members, production, staging } from "./kiosk.ts";

const { key, projectId } = ProjectFlagSchema.fields;

/** The key that another flag of the project has. */
export const takenKey = EntityKeySchema.make("new-checkout");

/** The key of a flag whose name and second value the server does not accept. */
export const refusedKey = EntityKeySchema.make("refused");

const issues = [
  { message: "not a name", path: ["name"] },
  { message: "not a value", path: ["variants", 1, "value"] },
];

export const listCalls = RpcGroup.make(
  Rpc.make("flags.create", {
    error: Schema.Union([InvalidFlag, KeyTaken]),
    payload: { ...FlagDetailsSchema.fields, key, projectId },
    success: ProjectFlagSchema,
  }),
  Rpc.make("environments.list", {
    payload: { projectId },
    success: Schema.Array(EnvironmentSchema),
  }),
  Rpc.make("members.list", {
    payload: { projectId },
    success: Schema.Array(MemberSchema),
  }),
  Rpc.make("users.list", { success: Schema.Array(UserSchema) })
);

const liveCalls = RpcGroup.make(
  Rpc.make("flags.watch", {
    error: ProjectNotFound,
    payload: { projectId },
    stream: true,
    success: LiveFlagsSchema,
  })
);

/** The flags of Kiosk, each with its state in every environment. */
export type Flags = readonly (typeof FlagOverviewSchema.Type)[];

/** The handlers for the list of flags. A new flag goes into `flags`. */
export const listHandlers = (flags: SubscriptionRef.SubscriptionRef<Flags>) =>
  listCalls.of({
    "environments.list": () => Effect.succeed([production, staging]),
    "flags.create": Effect.fnUntraced(function* (flag) {
      if (flag.key === refusedKey) {
        return yield* new InvalidFlag({ issues });
      }

      if (flag.key === takenKey) {
        return yield* new KeyTaken();
      }

      const created = {
        ...flag,
        createdAt: yield* DateTime.nowAsDate,
        id: FlagIdSchema.make("019c0000-0000-7000-8000-000000000101"),
        revision: 1,
      };

      yield* SubscriptionRef.update(
        flags,
        Arr.append({ ...created, environments: [] })
      );

      return created;
    }),
    "members.list": () => Effect.succeed(members),
    "users.list": () => Effect.succeed([jonas, lena]),
  });

/** Sends all flags at the start and after every change. */
export const liveRoute = (flags: SubscriptionRef.SubscriptionRef<Flags>) =>
  RpcServer.layerHttp({
    group: liveCalls,
    path: "/louver/live",
    protocol: "http",
  }).pipe(
    Layer.provide([
      liveCalls.toLayer({
        "flags.watch": () =>
          SubscriptionRef.changes(flags).pipe(
            Stream.map((all) =>
              LiveFlagsSchema.cases.Snapshot.make({ flags: all })
            )
          ),
      }),
      RpcSerialization.layerNdjson,
    ])
  );
