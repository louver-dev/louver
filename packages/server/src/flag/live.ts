import { LiveFlagsSchema, hasAllItems } from "@louver/contracts/flag/live";
import type { LiveSnapshotSchema } from "@louver/contracts/flag/live";
import { ForgottenSchema } from "@louver/contracts/flag/live-parts";
import type {
  LiveListSchema,
  LivePartSchema,
  LivePartsSchema,
} from "@louver/contracts/flag/live-parts";
import type { ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Stream from "effect/Stream";

import { requireVisible } from "#server/project/access.ts";
import { segmentOverviewReader } from "#server/segment/overview.ts";
import { projectVersionReader } from "#server/watch/project-version.ts";
import { rememberItems } from "#server/watch/remember-items.ts";
import { watchChanges } from "#server/watch/watch-changes.ts";
import { watchItems } from "#server/watch/watch-items.ts";

import { FlagOverviews } from "./overviews.ts";

const { Changed, ProjectChanged, SegmentsChanged, SegmentsSnapshot, Snapshot } =
  LiveFlagsSchema.cases;

type LiveEvent = typeof LiveFlagsSchema.Type;

type Part = typeof LivePartSchema.Type;

type EventsOf = Readonly<
  Record<
    Part,
    (
      projectId: ProjectId,
      version: string | undefined
    ) => Stream.Stream<LiveEvent, ProjectNotFound>
  >
>;

const signsOfLife = Stream.tick("15 seconds").pipe(
  Stream.drop(1),
  Stream.as(Changed.make({ deleted: [], flags: [] }))
);

const onlyFlags: typeof LivePartsSchema.Type = [{ part: "flags" }];

/** Fails when the session of the caller is over. By default, the caller has no session that can end. */
export const CallerSession = Context.Reference<
  Effect.Effect<void, Unauthorized>
>("@louver/server/flag/live/CallerSession", {
  defaultValue: () => Effect.void,
});

const requireAccess = (projectId: ProjectId) =>
  Effect.flatten(CallerSession).pipe(Effect.andThen(requireVisible(projectId)));

export class LiveFlags extends Context.Service<
  LiveFlags,
  {
    /** Reads all flags or all segments of the project. `watch` can go on from the version. Checks the session and the role of the caller. */
    readonly snapshot: (project: {
      readonly part: typeof LiveListSchema.Type;
      readonly projectId: ProjectId;
    }) => Effect.Effect<
      typeof LiveSnapshotSchema.Type,
      ProjectNotFound | Unauthorized
    >;

    /** Emits what is different in the given parts of the project since the versions that the caller knows, and then what changes. Without `parts`, it emits the flags. For a list without a version, it emits a snapshot first. Of the part `project`, it emits only the version, at the start and after each change. For a version that it does not remember, it emits `Forgotten` and nothing more of this part. Emits a `Changed` at least every 15 seconds, even if it is empty. Checks the session and the role of the caller before each element. Ends after 5 minutes. */
    readonly watch: (project: {
      readonly parts?: typeof LivePartsSchema.Type;
      readonly projectId: ProjectId;
    }) => Stream.Stream<
      LiveEvent | typeof ForgottenSchema.Type,
      ProjectNotFound | Unauthorized
    >;
  }
>()("@louver/server/flag/live/LiveFlags") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const flags = yield* FlagOverviews;

      const segments = yield* rememberItems({
        item: SegmentOverviewSchema,
        read: yield* segmentOverviewReader,
      });

      const watchFlags = yield* watchItems(flags);
      const watchSegments = yield* watchItems(segments);

      const watchVersion = yield* watchChanges({
        isSame: (left: string, right) => left === right,
        read: yield* projectVersionReader,
      });

      const events: EventsOf = {
        flags: Fn.flow(
          watchFlags,
          Stream.map(({ deleted, isSnapshot, items, version }) =>
            isSnapshot
              ? Snapshot.make({ flags: items, version })
              : Changed.make({ flags: items, deleted, version })
          )
        ),
        project: (projectId) =>
          Stream.map(watchVersion(projectId), (version) =>
            ProjectChanged.make({ version })
          ),
        segments: Fn.flow(
          watchSegments,
          Stream.map(({ deleted, isSnapshot, items, version }) =>
            isSnapshot
              ? SegmentsSnapshot.make({ segments: items, version })
              : SegmentsChanged.make({ segments: items, deleted, version })
          )
        ),
      };

      return LiveFlags.of({
        snapshot: ({ part, projectId }) =>
          events[part](projectId, undefined).pipe(
            Stream.filter(hasAllItems),
            Stream.tap(() => requireAccess(projectId)),
            Stream.runHead,
            Effect.flatMap(Effect.fromOption),
            Effect.catchTag("NoSuchElementError", Effect.die)
          ),
        watch: ({ parts = onlyFlags, projectId }) =>
          Stream.fromIterable(parts).pipe(
            Stream.flatMap(
              ({ part, version }) =>
                events[part](projectId, version).pipe(
                  Stream.map((event) =>
                    version !== undefined && hasAllItems(event)
                      ? ForgottenSchema.make({ part })
                      : event
                  ),
                  Stream.takeUntil(Predicate.isTagged("Forgotten"))
                ),
              { concurrency: "unbounded" }
            ),
            Stream.merge(signsOfLife),
            Stream.tap(() => requireAccess(projectId)),
            Stream.interruptWhen(Effect.sleep("5 minutes"))
          ),
      });
    })
  ).pipe(Layer.provide([Digest.layerWebCrypto, FlagOverviews.layer]));
}
