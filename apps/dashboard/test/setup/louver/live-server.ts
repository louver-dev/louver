import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { SegmentRevisionSchema } from "@louver/contracts/segment/config";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import { kioskIds } from "@louver/contracts/test-overview";
import type { Segment } from "@louver/core/ruleset/segment";
import { LiveRpcs } from "@louver/rpc/live";
import * as Arr from "effect/Array";
import * as SecureRandom from "effect/crypto/SecureRandom";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as RpcServer from "effect/rpc/RpcServer";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

const { ProjectChanged } = LiveFlagsSchema.cases;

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

/** The flags of Kiosk, each with its state in every environment. */
export type Flags = readonly (typeof FlagOverviewSchema.Type)[];

/** The version of the project that has these flags. */
export const versionOf = Fn.memoize((_: Flags) => SecureRandom.uuidV7Unsafe());

/** What a server sends to a page that asks for the version of the project. */
export type ProjectVersions = Stream.Stream<
  typeof LiveFlagsSchema.Type,
  ProjectNotFound
>;

/** Sends the version of all flags to a page that asks for it, at the start and, after `newsDelay`, for every change. */
export const liveRoute = (
  flags: SubscriptionRef.SubscriptionRef<Flags>,
  {
    newsDelay = 0,
    version = flags.pipe(
      SubscriptionRef.changes,
      Stream.zipWithIndex,
      Stream.mapEffect(([all, index]) =>
        Effect.succeed(ProjectChanged.make({ version: versionOf(all) })).pipe(
          Effect.delay(index === 0 ? 0 : newsDelay)
        )
      )
    ),
  }: {
    readonly newsDelay?: Duration.Input | undefined;
    readonly version?: ProjectVersions | undefined;
  }
) =>
  RpcServer.layerHttp({
    disableFatalDefects: true,
    group: LiveRpcs,
    path: "/louver/live",
    protocol: "http",
  }).pipe(
    Layer.provide([
      LiveRpcs.toLayer({
        "live.snapshot": () => Effect.die("No page asks for a snapshot"),
        "live.watch": () => version,
      }),
    ])
  );
