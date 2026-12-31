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
import type { SegmentRevisionSchema } from "@louver/contracts/segment/config";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { flagOf, kioskIds } from "@louver/contracts/test-overview";
import type { Segment } from "@louver/core/ruleset/segment";
import { LiveRpcs } from "@louver/rpc/live";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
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

/** A segment with everything that somebody saved for it in production, the oldest first. */
export interface KnownSegment {
  readonly details: typeof ProjectSegmentSchema.Type;
  readonly revisions: readonly (typeof SegmentRevisionSchema.Type)[];
}

const keysIn = (lists: Segment["included"]) =>
  Num.sumAll(Arr.map(lists, ({ keys }) => keys.length));

/** What the live connection sends about a segment that has these `uses`. Nobody has configured it outside of production. */
export const listedOf = (
  { details, revisions }: KnownSegment,
  environments: readonly {
    readonly id: (typeof ListedSegmentSchema.Type)["environments"][number]["environmentId"];
  }[],
  uses: (typeof SegmentOverviewSchema.Type)["uses"]
) => ({
  ...details,
  environments: Arr.map(environments, ({ id: environmentId }) => ({
    ...Arr.last(revisions).pipe(
      Option.filter(() => environmentId === kioskIds.environment),
      Option.match({
        onNone: () => ({ excluded: 0, included: 0, revision: 0, rules: 0 }),
        onSome: ({ actorId, config, createdAt: savedAt, revision }) => ({
          revision,
          excluded: keysIn(config.excluded),
          included: keysIn(config.included),
          lastChange: { actorId, createdAt: savedAt },
          rules: config.rules.length,
        }),
      })
    ),
    environmentId,
    uses: Arr.countBy(uses, (use) => use.environmentId === environmentId),
  })),
});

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
  segments: Stream.Stream<readonly (typeof ListedSegmentSchema.Type)[]>,
  {
    version,
  }: {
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
        "live.snapshot": ({ part }) =>
          lists[part].pipe(
            Stream.runHead,
            Effect.flatMap(Effect.fromOption),
            Effect.orDie
          ),
        "live.watch": ({ parts = [{ part: "flags" }] }) =>
          Stream.fromIterable(parts).pipe(
            Stream.flatMap(({ part }) => events[part], {
              concurrency: "unbounded",
            })
          ),
      }),
    ])
  );
};
