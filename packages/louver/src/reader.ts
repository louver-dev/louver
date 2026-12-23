import type { FlagDefinition } from "@louver/core/definition";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import type { Ruleset } from "@louver/core/ruleset";
import type { Duration } from "effect";
import { Deferred, Effect, Equal, Stream, SubscriptionRef } from "effect";

import { FlagContext } from "#louver/flag-context.ts";

export interface WaitOptions {
  /** How long the app may wait for the first rules at its start. Defaults to 5 seconds. */
  readonly waitAtMost?: Duration.Input | undefined;
}

const loadedFrom = (ruleset: Ruleset) => ({
  flagsWithWarning: new Set<string>(),
  ruleset,
});

const read = Effect.fnUntraced(function* <Value>(
  { flagsWithWarning, ruleset }: ReturnType<typeof loadedFrom>,
  flag: FlagDefinition<Value>
) {
  const evaluation = evaluate(ruleset, flag.key, yield* FlagContext);

  if (evaluation.type === "notServed") {
    yield* Effect.logDebug("Louver does not serve this flag").pipe(
      Effect.annotateLogs({ flag: flag.key })
    );

    return flag.default;
  }

  const value = flag.parse(evaluation.value);

  if (value !== undefined) {
    return value;
  }

  if (!flagsWithWarning.has(flag.key)) {
    flagsWithWarning.add(flag.key);
    yield* Effect.logWarning(
      "The value of this flag does not fit its definition"
    ).pipe(
      Effect.annotateLogs({ flag: flag.key, variant: evaluation.variant })
    );
  }

  return flag.default;
});

/** Keeps the last ruleset and evaluates flags with it. Its version may be lower than before, because somebody restored a backup. */
export const makeReader = Effect.fnUntraced(function* <R>(
  rulesets: Stream.Stream<Ruleset, never, R>,
  { waitAtMost = "5 seconds" }: WaitOptions = {}
) {
  const latest = yield* SubscriptionRef.make(
    loadedFrom({ flags: {}, segments: {}, version: 0 })
  );

  const isLoaded = yield* Deferred.make();

  yield* rulesets.pipe(
    Stream.runForEach((ruleset) =>
      SubscriptionRef.set(latest, loadedFrom(ruleset)).pipe(
        Effect.andThen(Deferred.succeed(isLoaded, undefined))
      )
    ),
    Effect.andThen(Deferred.succeed(isLoaded, undefined)),
    Effect.forkScoped
  );

  yield* Deferred.await(isLoaded).pipe(
    Effect.timeoutOrElse({
      duration: waitAtMost,
      orElse: () =>
        Effect.logWarning(
          "Louver did not answer in time. Flags have their defaults until it does"
        ),
    })
  );

  return {
    changes: <Value>(flag: FlagDefinition<Value>) =>
      SubscriptionRef.changes(latest).pipe(
        Stream.mapEffect((loaded) => read(loaded, flag)),
        Stream.changesWith((left, right) => Equal.equals(left, right))
      ),
    forClient: Effect.gen(function* () {
      const { ruleset } = yield* SubscriptionRef.get(latest);

      return evaluateClientSide(ruleset, yield* FlagContext);
    }),
    get: <Value>(flag: FlagDefinition<Value>) =>
      Effect.flatMap(SubscriptionRef.get(latest), (loaded) =>
        read(loaded, flag)
      ),
  };
});
