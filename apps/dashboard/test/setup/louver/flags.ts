import { RevisionConflict } from "@louver/contracts/flag/config";
import { VariantInUse } from "@louver/contracts/flag/flag";
import type { LiveSnapshotSchema } from "@louver/contracts/flag/live";
import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type {
  LiveListSchema,
  LivePartSchema,
} from "@louver/contracts/flag/live-parts";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { FlagIdSchema } from "@louver/contracts/id";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EntityKeySchema, KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { UserId } from "@louver/contracts/user/user";
import { LiveRpcs } from "@louver/rpc/live";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { production } from "../kiosk.ts";
import type { HandlersOf } from "./calls.ts";

/** The key that another flag of the project has. */
export const takenKey = EntityKeySchema.make("new-checkout");

/** The key of a flag whose name and second value the server does not accept. */
export const refusedKey = EntityKeySchema.make("refused");

const issues = [
  { message: "not a name", path: ["name"] },
  { message: "not a value", path: ["variants", 1, "value"] },
];

/** The flags of Kiosk, each with its state in every environment. */
export type Flags = readonly (typeof FlagOverviewSchema.Type)[];

/** What Jonas writes into a flag a moment before the user saves its details for the first time. */
export type RivalDetails = Partial<typeof FlagOverviewSchema.Type>;

const isRivalNeeded = (
  flag: typeof FlagOverviewSchema.Type,
  expectedRevision: number
) => flag.revision === 1 && expectedRevision === 1;

export interface ListStart {
  /** How long the flags take to arrive on each live connection. */
  readonly flagsDelay?: Duration.Input;
  /** Whether only admins can change flags in production. The server takes nobody for an admin. */
  readonly isForAdmins?: boolean;
  /** Who lost the role in the project a moment ago, so the list of members still has them. */
  readonly leaver?: UserId;
  readonly rivalDetails?: RivalDetails;
}

/** The handlers for the list of flags. A new flag goes into `flags`, and every variant of a flag is in use in production. */
export const listHandlers = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  { isForAdmins = false, leaver, rivalDetails: rival }: ListStart
) =>
  ({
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
    "flags.list": () => SubscriptionRef.get(flags),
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
  }) satisfies Pick<
    HandlersOf<"flags">,
    "flags.create" | "flags.delete" | "flags.list" | "flags.update"
  >;

const versionOf = Fn.memoize((_: Flags) => SecureRandom.uuidV7Unsafe());

/** Sends all flags, and all segments to a page that asks for them, at the start and after every change. */
export const liveRoute = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  segments: Stream.Stream<readonly (typeof SegmentOverviewSchema.Type)[]>,
  { flagsDelay = 0 }: ListStart
) => {
  const snapshots: Readonly<
    Record<
      typeof LiveListSchema.Type,
      Stream.Stream<typeof LiveSnapshotSchema.Type>
    >
  > = {
    flags: flags.pipe(
      SubscriptionRef.changes,
      Stream.onStart(Effect.sleep(flagsDelay)),
      Stream.map((all) =>
        LiveFlagsSchema.cases.Snapshot.make({ flags: all, version: "flags" })
      )
    ),
    segments: Stream.map(segments, (all) =>
      LiveFlagsSchema.cases.SegmentsSnapshot.make({
        segments: all,
        version: "segments",
      })
    ),
  };

  const events: Readonly<
    Record<
      typeof LivePartSchema.Type,
      Stream.Stream<typeof LiveFlagsSchema.Type>
    >
  > = {
    ...snapshots,
    project: flags.pipe(
      SubscriptionRef.changes,
      Stream.map((all) =>
        LiveFlagsSchema.cases.ProjectChanged.make({ version: versionOf(all) })
      )
    ),
  };

  return RpcServer.layerHttp({
    group: LiveRpcs,
    path: "/louver/live",
    protocol: "http",
  }).pipe(
    Layer.provide([
      LiveRpcs.toLayer({
        "flags.snapshot": ({ part }) =>
          snapshots[part].pipe(
            Stream.runHead,
            Effect.flatMap(Effect.fromOption),
            Effect.orDie
          ),
        "flags.watch": ({ parts = [{ part: "flags" }] }) =>
          Stream.fromIterable(parts).pipe(
            Stream.flatMap(({ part }) => events[part], {
              concurrency: "unbounded",
            })
          ),
      }),
    ])
  );
};
