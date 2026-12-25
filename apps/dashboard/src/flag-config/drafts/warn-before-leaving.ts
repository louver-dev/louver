import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

const warn = (event: Event) => {
  event.preventDefault();
};

const tab = () =>
  Predicate.hasProperty(globalThis, "window")
    ? globalThis.window
    : new EventTarget();

/** Lets the browser ask before the user closes or reloads the tab. Subscribe to it only while something would get lost. */
export const warnBeforeLeaving = Subscription.make(
  "WarnBeforeLeaving",
  Effect.acquireRelease(
    Effect.sync(() => {
      const target = tab();

      target.addEventListener("beforeunload", warn);

      return target;
    }),
    (target) =>
      Effect.sync(() => {
        target.removeEventListener("beforeunload", warn);
      })
  ).pipe(Effect.andThen(Effect.never), Stream.fromEffectDrain)
);
