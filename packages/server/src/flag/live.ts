import { LiveFlagsSchema } from "@louver/contracts/flag/live";
import type { LivePartsSchema } from "@louver/contracts/flag/live";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import type { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { requireVisible } from "../project/access.ts";
import { segmentOverviewReader } from "../segment/overview.ts";
import { watchItems } from "../watch/watch-items.ts";
import { flagOverviewReader } from "./overview.ts";

const { Changed, SegmentsChanged, SegmentsSnapshot, Snapshot } =
  LiveFlagsSchema.cases;

type LiveEvent = typeof LiveFlagsSchema.Type;

type Part = (typeof LivePartsSchema.Type)[number]["part"];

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

export class LiveFlags extends Context.Service<
  LiveFlags,
  {
    /** Emits what is different in the given parts of the project since the versions that the caller knows, and then what changes. Without `parts`, it emits the flags. Emits a `Changed` at least every 15 seconds, even if it is empty. Checks the session and the role of the caller before each element. Ends after 5 minutes. */
    readonly watch: (project: {
      readonly parts?: typeof LivePartsSchema.Type;
      readonly projectId: ProjectId;
    }) => Stream.Stream<
      typeof LiveFlagsSchema.Type,
      ProjectNotFound | Unauthorized
    >;
  }
>()("@louver/server/flag/live/LiveFlags") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const watchFlags = yield* watchItems({
        item: FlagOverviewSchema,
        read: yield* flagOverviewReader,
      });

      const watchSegments = yield* watchItems({
        item: SegmentOverviewSchema,
        read: yield* segmentOverviewReader,
      });

      const events: EventsOf = {
        flags: Fn.flow(
          watchFlags,
          Stream.map(({ deleted, isSnapshot, items: flags, version }) =>
            isSnapshot
              ? Snapshot.make({ flags, version })
              : Changed.make({ deleted, flags, version })
          )
        ),
        segments: Fn.flow(
          watchSegments,
          Stream.map(({ deleted, isSnapshot, items: segments, version }) =>
            isSnapshot
              ? SegmentsSnapshot.make({ segments, version })
              : SegmentsChanged.make({ deleted, segments, version })
          )
        ),
      };

      return LiveFlags.of({
        watch: ({ parts = onlyFlags, projectId }) =>
          Stream.fromIterable(parts).pipe(
            Stream.flatMap(
              ({ part, version }) => events[part](projectId, version),
              { concurrency: "unbounded" }
            ),
            Stream.merge(signsOfLife),
            Stream.tap(() => Effect.flatten(CallerSession)),
            Stream.tap(() => requireVisible(projectId)),
            Stream.interruptWhen(Effect.sleep("5 minutes"))
          ),
      });
    })
  ).pipe(Layer.provide(Digest.layerWebCrypto));
}
