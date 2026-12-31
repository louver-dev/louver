import type { ProjectId } from "@louver/contracts/id";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { FlagOverviews } from "#server/flag/overviews.ts";
import { SegmentOverviews } from "#server/segment/overviews.ts";

import { Services } from "./shop.ts";

export const Watching = Layer.mergeAll(
  FlagOverviews.layer,
  SegmentOverviews.layer,
  Services
);

export const firstOf = <A, E, R>(stream: Stream.Stream<A, E, R>) =>
  stream.pipe(Stream.runHead, Effect.flatMap(Effect.fromOption));

/** The flags and the segments that the pages of a project show. */
export const watchedLists = Effect.fnUntraced(function* (projectId: ProjectId) {
  const flags = yield* FlagOverviews;
  const segments = yield* SegmentOverviews;

  const { items: shownFlags } = yield* flags.latest(projectId);
  const { items: shownSegments } = yield* segments.latest(projectId);

  return { flags: shownFlags, segments: shownSegments };
});
