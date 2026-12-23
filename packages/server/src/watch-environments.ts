import type { EnvironmentId } from "@louver/contracts/id";
import { ChangeSignal } from "@louver/db/change-signal";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as RcMap from "effect/RcMap";
import * as Schedule from "effect/Schedule";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

const longestDelayOfLostSignals = "30 seconds";

type Expected<E> = Exclude<
  E,
  { readonly _tag: EffectDrizzleQueryError["_tag"] }
>;

/** Creates streams that read an environment again after each change. All readers of one environment share the reads. If a read fails, the stream tries again every second. */
export const watchEnvironments = Effect.fnUntraced(function* <
  A,
  E extends { readonly _tag: string } = never,
>({
  isSame,
  read,
}: {
  readonly isSame: (left: A, right: A) => boolean;
  readonly read: (
    environmentId: EnvironmentId
  ) => Effect.Effect<A, E | EffectDrizzleQueryError>;
}) {
  const signal = yield* ChangeSignal;
  const ownContext = yield* Effect.context();

  const readUntilItWorks = (environmentId: EnvironmentId) =>
    read(environmentId).pipe(
      Effect.catchTag("EffectDrizzleQueryError", Effect.die),
      Effect.tapDefect((defect) =>
        Effect.logWarning(
          "Could not read an environment. Trying again in 1 second",
          defect
        )
      ),
      Effect.sandbox,
      Effect.retry({
        schedule: Schedule.spaced("1 second"),
        while: (cause) => Cause.hasDies(cause),
      }),
      Effect.catch((error) => Effect.failCause(error)),
      Effect.annotateLogs({ environmentId })
    );

  const watched: RcMap.RcMap<
    EnvironmentId,
    Stream.Stream<A, Expected<E>>
  > = yield* RcMap.make({
    lookup: (environmentId: EnvironmentId) =>
      signal.changes(environmentId).pipe(
        Stream.merge(Stream.drop(Stream.tick(longestDelayOfLostSignals), 1)),
        Stream.buffer({ capacity: 1, strategy: "sliding" }),
        Stream.mapEffect(() => readUntilItWorks(environmentId)),
        Stream.changesWith(isSame),
        Stream.tapCause(() => RcMap.invalidate(watched, environmentId)),
        Stream.broadcast({ capacity: 1, replay: 1, strategy: "sliding" }),
        Effect.updateContext((caller: Context.Context<Scope.Scope>) =>
          Context.add(ownContext, Scope.Scope, Context.get(caller, Scope.Scope))
        )
      ),
  });

  return (environmentId: EnvironmentId) =>
    Stream.unwrap(RcMap.get(watched, environmentId));
});
