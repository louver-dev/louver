import type { EnvironmentId } from "@louver/contracts/id";
import { ChangeSignal } from "@louver/db/change-signal";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import { Cause, Context, Effect, RcMap, Schedule, Scope, Stream } from "effect";

const longestDelayOfLostSignals = "30 seconds";

type Expected<E> = Exclude<
  E,
  { readonly _tag: EffectDrizzleQueryError["_tag"] }
>;

/** Reads again after each change of an environment. All readers of one environment share the reads. A failing database only delays them, and so does a row that this version cannot read, such as one of a newer version. */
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
        Effect.logWarning("Reading an environment failed", defect)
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
