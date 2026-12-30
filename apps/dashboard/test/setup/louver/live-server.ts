import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { LiveSnapshotSchema } from "@louver/contracts/flag/live";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import type {
  LiveListSchema,
  LivePartSchema,
  LivePartsSchema,
} from "@louver/contracts/flag/live-parts";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { flagOf } from "@louver/contracts/test-overview";
import { LiveRpcs } from "@louver/rpc/live";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

type Parts = typeof LivePartsSchema.Type;

type List = typeof LiveListSchema.Type;

const { Changed, ProjectChanged, SegmentsChanged, SegmentsSnapshot, Snapshot } =
  LiveFlagsSchema.cases;

/** All flags and all segments that `recordingServer` has. */
export const snapshots = {
  flags: Snapshot.make({ flags: [flagOf(1)], version: "first flags" }),
  segments: SegmentsSnapshot.make({ segments: [], version: "no segments" }),
};

/** What `recordingServer` sends for a version that it knows. */
export const unchanged = {
  flags: Changed.make({ deleted: [], flags: [], version: "first flags" }),
  segments: SegmentsChanged.make({
    deleted: [],
    segments: [],
    version: "no segments",
  }),
};

const answer = ({ part, version }: Parts[number]) => {
  if (part === "project") {
    return ProjectChanged.make({ version: "first" });
  }

  if (version === snapshots[part].version) {
    return unchanged[part];
  }

  return version === undefined
    ? snapshots[part]
    : ForgottenSchema.make({ part });
};

/** A server that never ends a connection. It knows only the versions of `snapshots`. `loads` has the parts that somebody loaded, `requests` the parts that each connection asked for, and `connected` how many connections are open. */
export const recordingServer = () => {
  const connected = Ref.makeUnsafe(0);
  const loads = Ref.makeUnsafe(Arr.empty<List>());
  const requests = Ref.makeUnsafe(Arr.empty<Parts>());

  const server = {
    load: ({ part }: { readonly part: List }) =>
      Ref.update(loads, Arr.append(part)).pipe(Effect.as(snapshots[part])),
    watch: ({ parts }: { readonly parts: Parts }) =>
      Stream.fromIterable(parts).pipe(
        Stream.map(answer),
        Stream.concat(Stream.never),
        Stream.onStart(
          Effect.andThen(
            Ref.update(requests, Arr.append(parts)),
            Ref.update(connected, Num.increment)
          )
        ),
        Stream.ensuring(Ref.update(connected, Num.decrement))
      ),
  };

  return { connected, loads, requests, server };
};

/** The flags of Kiosk, each with its state in every environment. */
export type Flags = readonly (typeof FlagOverviewSchema.Type)[];

/** The version of the project that has these flags. */
export const versionOf = Fn.memoize((_: Flags) => SecureRandom.uuidV7Unsafe());

/** What a server sends to a page that asks for the version of the project. */
export type ProjectVersions = Stream.Stream<
  typeof LiveFlagsSchema.Type,
  ProjectNotFound
>;

/** Sends the version of all flags, all flags, and all segments to a page that asks for them, at the start and after every change. */
export const liveRoute = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  segments: Stream.Stream<readonly (typeof SegmentOverviewSchema.Type)[]>,
  {
    flagsDelay = 0,
    version,
  }: {
    readonly flagsDelay?: Duration.Input | undefined;
    readonly version?: ProjectVersions | undefined;
  }
) => {
  const lists: Readonly<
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

  const events: Readonly<Record<typeof LivePartSchema.Type, ProjectVersions>> =
    {
      ...lists,
      project:
        version ??
        flags.pipe(
          SubscriptionRef.changes,
          Stream.map((all) =>
            LiveFlagsSchema.cases.ProjectChanged.make({
              version: versionOf(all),
            })
          )
        ),
    };

  return RpcServer.layerHttp({
    disableFatalDefects: true,
    group: LiveRpcs,
    path: "/louver/live",
    protocol: "http",
  }).pipe(
    Layer.provide([
      LiveRpcs.toLayer({
        "flags.snapshot": ({ part }) =>
          lists[part].pipe(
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
