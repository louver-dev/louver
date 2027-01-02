import type { EnvironmentId } from "@louver/contracts/id";
import { ChangeSignal } from "@louver/db/change-signal";
import { Rulesets } from "@louver/server/rulesets";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

/** A signal that tells a reader about no change. */
export const loseSignals = Layer.succeed(ChangeSignal, {
  announce: () => Effect.void,
  changes: () => Stream.make(undefined),
});

/** The versions of an environment that a reader hears about from now on. */
export const versionsOf = Effect.fnUntraced(function* (
  environmentId: EnvironmentId
) {
  const { changes } = yield* Rulesets;
  const versions = yield* Queue.unbounded<number>();

  yield* changes(environmentId).pipe(
    Stream.runForEach(({ version }) => Queue.offer(versions, version)),
    Effect.forkScoped
  );

  return versions;
});
