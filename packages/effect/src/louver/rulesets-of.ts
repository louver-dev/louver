import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

/**
 * Follows the newest flags of a database.
 *
 * `keepFresh` loads the flags if they are old, or waits until they are. `listen` calls a function after each change, and returns a function that ends this.
 *
 * @returns A stream that emits the rules after `ready`, and then each new version. A reader that is slow gets only the last one. `keepFresh` runs again and again until the stream ends.
 */
export const rulesetsOf = ({
  keepFresh,
  listen,
  ready,
  ruleset,
}: {
  readonly keepFresh: Effect.Effect<void>;
  readonly listen: (listener: () => void) => () => void;
  readonly ready: Effect.Effect<void>;
  readonly ruleset: () => Ruleset;
}) =>
  Stream.callback<Ruleset>(
    (queue) => {
      const emit = () => {
        Queue.offerUnsafe(queue, ruleset());
      };

      const listening = Effect.acquireRelease(
        Effect.sync(() => listen(emit)),
        (stop) => Effect.sync(stop)
      );

      return ready.pipe(
        Effect.andThen(listening),
        Effect.andThen(Effect.sync(emit)),
        Effect.andThen(Effect.forever(keepFresh))
      );
    },
    { bufferSize: 1, strategy: "sliding" }
  );
