import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import { ChangeSignal } from "@louver/db/change-signal";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as RcMap from "effect/RcMap";
import * as Schedule from "effect/Schedule";
import * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

const longestDelayOfLostSignals = "30 seconds";

type Expected<E> = Exclude<
  E,
  { readonly _tag: EffectDrizzleQueryError["_tag"] }
>;

/** Runs a read again every second until the database answers. A read gets one minute, so that it can wait for a busy database but not forever for a dead connection. */
export const retryRead = <A, E extends { readonly _tag: string } = never>(
  read: Effect.Effect<A, E | EffectDrizzleQueryError>
) =>
  read.pipe(
    Effect.catchTag("EffectDrizzleQueryError", Effect.die),
    Effect.timeoutOrElse({
      duration: "1 minute",
      orElse: () => Effect.die(new Cause.TimeoutError("Read timed out")),
    }),
    Effect.tapDefect((defect) =>
      Effect.logWarning(
        "Could not read after a change. Trying again in 1 second",
        defect
      )
    ),
    Effect.sandbox,
    Effect.retry({
      schedule: Schedule.spaced("1 second"),
      while: (cause) => Cause.hasDies(cause),
    }),
    Effect.catch(Effect.failCause)
  );

/** Creates streams that read a project or an environment again after each change. `read` also gets what it returned last, so it can return the same value without a complete read. All readers of the same id share the reads. If a read fails, the stream tries again every second. */
export const watchChanges = Effect.fnUntraced(function* <
  Id extends EnvironmentId | ProjectId,
  A,
  E extends { readonly _tag: string } = never,
>({
  isSame,
  read,
}: {
  readonly isSame: (left: A, right: A) => boolean;
  readonly read: (
    id: Id,
    latest: A | undefined
  ) => Effect.Effect<A, E | EffectDrizzleQueryError>;
}) {
  const signal = yield* ChangeSignal;
  const ownContext = yield* Effect.context();

  const watched: RcMap.RcMap<
    Id,
    Stream.Stream<A, Expected<E>>
  > = yield* RcMap.make({
    lookup: (id: Id) =>
      signal.changes(id).pipe(
        Stream.merge(Stream.drop(Stream.tick(longestDelayOfLostSignals), 1)),
        Stream.buffer({ capacity: 1, strategy: "sliding" }),
        Stream.mapAccumEffect(Option.none<A>, (latest) =>
          Effect.map(
            read(id, Option.getOrUndefined(latest)).pipe(
              retryRead,
              Effect.annotateLogs({ id })
            ),
            (next) => [Option.some(next), [next]]
          )
        ),
        Stream.changesWith(isSame),
        Stream.tapCause(() => RcMap.invalidate(watched, id)),
        Stream.broadcast({ capacity: 1, replay: 1, strategy: "sliding" }),
        Effect.updateContext((caller: Context.Context<Scope.Scope>) =>
          Context.add(ownContext, Scope.Scope, Context.get(caller, Scope.Scope))
        )
      ),
  });

  return (id: Id) => watched.pipe(RcMap.get(id), Stream.unwrap);
});
