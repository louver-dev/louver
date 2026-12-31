import * as Effect from "effect/Effect";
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

/** Waits until nobody sees the page any more. */
export const untilHidden = (visibility: Query.Signal) =>
  until(visibility, false);
