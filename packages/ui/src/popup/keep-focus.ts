import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";

const dialog = '[role="alertdialog"], [role="dialog"]';

const watch = (place: HTMLElement, next: string) => {
  const page = place.ownerDocument;
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };

  const focused = () => Option.fromNullishOr(page.activeElement);

  const isInDialog = () =>
    Option.exists(focused(), (element) => {
      const around = element.closest(dialog);

      return around !== null && !around.contains(place);
    });

  const focusedHere = () =>
    Option.filter(focused(), (element) => place.contains(element));

  let last = focusedHere();

  const changes = new MutationObserver(() => {
    const isGone = Option.exists(last, ({ isConnected }) => !isConnected);

    if (!isGone || isInDialog()) {
      return;
    }

    last = Option.none();

    if (page.activeElement === page.body) {
      place.querySelector<HTMLElement>(next)?.focus({ preventScroll: true });
    }
  });

  changes.observe(page.body, { childList: true, subtree: true });

  page.addEventListener(
    "focusin",
    () => {
      if (!isInDialog()) {
        last = focusedHere();
      }
    },
    options
  );

  page.addEventListener(
    "pointerdown",
    ({ target }) => {
      if (!isInDialog()) {
        last = Option.filter(
          last,
          (element) => target instanceof Node && element.contains(target)
        );
      }
    },
    options
  );

  return () => {
    listening.abort();

    changes.disconnect();
  };
};

/**
 * Keeps the focus in a place where things come and go. If the button or the field with the focus goes
 * away, the first element that fits the CSS selector `next` gets the focus. It does nothing if the
 * person is somewhere else by then, or pressed on a text. If the button goes away while the dialog that
 * it opened is open, the focus moves when the dialog closes.
 */
export const KeepFocus = Mount.makeStream(
  "KeepFocus",
  { args: { next: Schema.String } },
  (place: HTMLElement, { next }) =>
    Effect.acquireRelease(
      Effect.sync(() => watch(place, next)),
      (stop) => Effect.sync(stop)
    ).pipe(Effect.andThen(Effect.never), Effect.scoped, Stream.fromEffectDrain)
);
