import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { signOfLife } from "@louver/core/sdk/events";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Stream from "effect/Stream";

/**
 * Sends the flags to one SDK as server-sent events: first everything, and after each change what is different. A reader that is slow gets several changes as one.
 *
 * @param rulesets - The newest rules, and then each new version. A buffer reads it all the time, so the events end with it even if nobody reads them, and a sign of life does not interrupt it.
 * @param nextEvent - Returns the event for the newest rules, or `undefined` if nothing is different for the SDK.
 * @returns The text of the events.
 */
export const streamFlags = (
  rulesets: Stream.Stream<Ruleset>,
  nextEvent: (ruleset: Ruleset) => string | undefined
) =>
  Stream.transformPull(
    rulesets.pipe(
      Stream.buffer({ capacity: 1, strategy: "sliding" }),
      Stream.map((ruleset) => nextEvent(ruleset)),
      Stream.filter(Predicate.isNotUndefined)
    ),
    (pull) =>
      pull.pipe(
        Effect.timeoutOrElse({
          duration: signOfLife.after,
          orElse: () => Effect.succeed(Arr.of(signOfLife.event)),
        }),
        Effect.succeed
      )
  );
