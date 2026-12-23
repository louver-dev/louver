import type { EnvironmentId } from "@louver/contracts/id";
import { Rulesets } from "@louver/server/rulesets";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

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
