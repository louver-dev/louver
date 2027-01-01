import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";

const watch = (place: HTMLElement) => {
  const page = place.ownerDocument;
  const listening = new AbortController();
  const { signal } = listening;
  let isInUse = place.contains(page.activeElement);

  const changes = new MutationObserver(() => {
    if (isInUse && page.activeElement === page.body) {
      place.querySelector<HTMLElement>("button")?.focus();
    }
  });

  changes.observe(place, { childList: true, subtree: true });

  page.addEventListener(
    "focusin",
    () => {
      isInUse = place.contains(page.activeElement);
    },
    { signal }
  );

  page.addEventListener(
    "pointerdown",
    ({ target }) => {
      isInUse = target instanceof Node && place.contains(target);
    },
    { capture: true, signal }
  );

  return () => {
    listening.abort();

    changes.disconnect();
  };
};

/**
 * Keeps the focus in a place whose button another one can replace, for example when a short menu turns
 * into a list with a search. If somebody was on the old button or in its list, the new button gets the
 * focus.
 */
export const KeepFocus = Mount.makeStream(
  "KeepFocus",
  {},
  (place: HTMLElement) =>
    Effect.acquireRelease(
      Effect.sync(() => watch(place)),
      (stop) => Effect.sync(stop)
    ).pipe(Effect.andThen(Effect.never), Effect.scoped, Stream.fromEffectDrain)
);
