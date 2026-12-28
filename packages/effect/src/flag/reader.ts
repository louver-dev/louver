import type { FlagDefinition } from "@louver/core/definition";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import * as Deferred from "effect/Deferred";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import { FlagContext } from "./context.ts";

/** How long an app waits for its flags. */
export interface WaitOptions {
  /** The maximum time that the app waits for the first flags when it starts. Defaults to 5 seconds. */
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
  const context = yield* FlagContext;
  const evaluation = evaluate(ruleset, flag.key, context);

  if (evaluation.type === "notServed") {
    yield* Effect.logDebug(
      "Louver does not know this flag. The app uses the default value"
    ).pipe(Effect.annotateLogs({ flag: flag.key }));

    return flag.default;
  }

  const value = flag.parse(evaluation.value);

  if (value !== undefined) {
    return value;
  }

  if (!flagsWithWarning.has(flag.key)) {
    flagsWithWarning.add(flag.key);

    yield* Effect.logWarning(
      "The value of this flag does not match its definition. The app uses the default value"
    ).pipe(
      Effect.annotateLogs({ flag: flag.key, variant: evaluation.variant })
    );
  }

  return flag.default;
});

/** Evaluates flags with the newest rules of a stream. Until the first rules arrive, each flag has its default value. */
export const flagsFrom = Effect.fnUntraced(function* <R>(
  rulesets: Stream.Stream<Ruleset, never, R>,
  { waitAtMost = "5 seconds" }: WaitOptions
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
          "The app did not get its flags from Louver in time. They have their default values until it gets them"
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

      const context = yield* FlagContext;

      return evaluateClientSide(ruleset, context);
    }),
    get: <Value>(flag: FlagDefinition<Value>) =>
      latest.pipe(
        SubscriptionRef.get,
        Effect.flatMap((loaded) => read(loaded, flag))
      ),
  };
});
