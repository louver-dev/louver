import type { ProjectId } from "@louver/contracts/id";
import { LiveFlags } from "@louver/server/live-flags";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { Services } from "./shop.ts";

export const Watching = Layer.mergeAll(Services, LiveFlags.layer);

export const firstOf = <A, E, R>(stream: Stream.Stream<A, E, R>) =>
  stream.pipe(Stream.runHead, Effect.flatMap(Effect.fromOption));

/** The lists that a page gets when somebody opens it. */
export const watchedLists = Effect.fnUntraced(function* (projectId: ProjectId) {
  const { watch } = yield* LiveFlags;

  const flags = yield* firstOf(
    watch({ parts: [{ part: "flags" }], projectId })
  );

  const segments = yield* firstOf(
    watch({ parts: [{ part: "segments" }], projectId })
  );

  return {
    flags: "flags" in flags ? flags.flags : [],
    segments: "segments" in segments ? segments.segments : [],
  };
});
