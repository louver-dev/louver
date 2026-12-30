import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Query from "effect/ui/Query";

const until = ({ get, subscribe }: Query.Signal, isVisible: boolean) =>
  Effect.suspend(() =>
    get() === isVisible
      ? Effect.undefined
      : Effect.callback<undefined>((resume) => {
          const unsubscribe = subscribe(() => {
            unsubscribe();

            resume(Effect.undefined);
          });

          return Effect.sync(unsubscribe);
        })
  );

/** Waits until a person sees the page. */
export const untilVisible = (visibility: Query.Signal) =>
  until(visibility, true);

/** Runs the effect while a person sees the page. If they leave, it stops, and starts again when they come back. */
export const whileVisible: <A, E>(
  visibility: Query.Signal,
  effect: Effect.Effect<A, E>
) => Effect.Effect<A, E> = (visibility, effect) =>
  untilVisible(visibility).pipe(
    Effect.andThen(
      Effect.raceFirst(
        Effect.asSome(effect),
        Effect.as(until(visibility, false), Option.none())
      )
    ),
    Effect.flatMap((result) =>
      Option.isSome(result)
        ? Effect.succeed(result.value)
        : whileVisible(visibility, effect)
    )
  );
