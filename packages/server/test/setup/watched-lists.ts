import type { ProjectId } from "@louver/contracts/id";
import { LiveFlags } from "@louver/server/live-flags";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { FlagOverviews } from "#server/flag/overviews.ts";

import { Services } from "./shop.ts";

export const Watching = Layer.mergeAll(
  FlagOverviews.layer,
  LiveFlags.layer,
  Services
);

export const firstOf = <A, E, R>(stream: Stream.Stream<A, E, R>) =>
  stream.pipe(Stream.runHead, Effect.flatMap(Effect.fromOption));

/** The flags and the segments that the pages of a project show. */
export const watchedLists = Effect.fnUntraced(function* (projectId: ProjectId) {
  const { watch } = yield* LiveFlags;

  const flags = yield* FlagOverviews;
  const { overview } = yield* flags.latest(projectId);

  const segments = yield* firstOf(
    watch({ parts: [{ part: "segments" }], projectId })
  );

  return {
    flags: overview.items,
    segments: "segments" in segments ? segments.segments : [],
  };
});
