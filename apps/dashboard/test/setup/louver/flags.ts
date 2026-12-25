import { RevisionConflict } from "@louver/contracts/flag/config";
import {
  FlagDetailsSchema,
  FlagRefSchema,
  ProjectFlagSchema,
  VariantInUse,
} from "@louver/contracts/flag/flag";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { MemberSchema } from "@louver/contracts/project/member";
import { ProjectNotFound } from "@louver/contracts/project/project";
import type { UserId } from "@louver/contracts/user/user";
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

import {
  jonas,
  lena,
  members,
  mira,
  production,
  staging,
  tom,
} from "../kiosk.ts";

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
  Rpc.make("flags.delete", { error: Forbidden, payload: FlagRefSchema }),
  Rpc.make("flags.update", {
    error: Schema.Union([
      Forbidden,
      InvalidFlag,
      RevisionConflict,
      VariantInUse,
    ]),
    payload: {
      ...FlagRefSchema.fields,
      ...FlagDetailsSchema.fields,
      expectedRevision: Schema.Natural,
    },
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

/** What Jonas writes into a flag a moment before the user saves its details for the first time. */
export type RivalDetails = Partial<typeof FlagOverviewSchema.Type>;

const isRivalNeeded = (
  flag: typeof FlagOverviewSchema.Type,
  expectedRevision: number
) => flag.revision === 1 && expectedRevision === 1;

const environmentsWhen = {
  broken: () => Effect.die("The database is gone"),
  missing: () => Effect.succeed([]),
};

export interface ListStart {
  /** What is wrong with the environments. Without it there are Production and Staging. */
  readonly environmentsAre?: keyof typeof environmentsWhen;
  /** Whether only admins can change flags in production. The server takes nobody for an admin. */
  readonly isForAdmins?: boolean;
  /** Who lost the role in the project a moment ago, so the list of members still has them. */
  readonly leaver?: UserId;
  readonly rivalDetails?: RivalDetails;
}

/** The handlers for the list of flags. A new flag goes into `flags`, and every variant of a flag is in use in production. */
export const listHandlers = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  {
    environmentsAre,
    isForAdmins = false,
    leaver,
    rivalDetails: rival,
  }: ListStart
) =>
  listCalls.of({
    "environments.list": () =>
      environmentsAre === undefined
        ? Effect.succeed([{ ...production, adminsOnly: isForAdmins }, staging])
        : environmentsWhen[environmentsAre](),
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
    "flags.delete": ({ flagId }) =>
      isForAdmins
        ? Effect.fail(new Forbidden({ needs: "admin" }))
        : SubscriptionRef.update(
            flags,
            Arr.filter(({ id }) => id !== flagId)
          ),
    "flags.update": Effect.fnUntraced(function* ({
      expectedRevision,
      flagId,
      ...details
    }) {
      const change = (next: Partial<typeof FlagOverviewSchema.Type>) =>
        SubscriptionRef.updateAndGet(
          flags,
          Arr.map((flag) =>
            flag.id === flagId
              ? { ...flag, ...next, revision: flag.revision + 1 }
              : flag
          )
        ).pipe(Effect.flatMap(savedFlag));

      const savedFlag = (all: Flags) =>
        Arr.findFirst(all, ({ id }) => id === flagId).pipe(
          Effect.fromOption,
          Effect.orDie
        );

      const known = yield* flags.pipe(
        SubscriptionRef.get,
        Effect.flatMap(savedFlag)
      );

      const { revision } =
        rival !== undefined && isRivalNeeded(known, expectedRevision)
          ? yield* change(rival)
          : known;

      if (revision !== expectedRevision) {
        return yield* new RevisionConflict({ currentRevision: revision });
      }

      if (isForAdmins && details.clientSide !== known.clientSide) {
        return yield* new Forbidden({ needs: "admin" });
      }

      if (leaver !== undefined && details.maintainerId === leaver) {
        return yield* new InvalidFlag({
          issues: [{ message: "no role", path: ["maintainerId"] }],
        });
      }

      const missing = Arr.filter(
        known.variants,
        ({ id }) => !Arr.some(details.variants, (variant) => variant.id === id)
      );

      if (Arr.isReadonlyArrayNonEmpty(missing)) {
        return yield* new VariantInUse({
          uses: Arr.map(missing, ({ id }) => ({
            environmentId: production.id,
            variant: id,
          })),
        });
      }

      return yield* change(details);
    }),
    "members.list": () => Effect.succeed(members),
    "users.list": () => Effect.succeed([jonas, lena, mira, tom]),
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
