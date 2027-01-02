import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";

const dialog = '[role="alertdialog"], [role="dialog"]';
const openModal = '[aria-modal="true"]:not([inert])';

const watch = (
  place: HTMLElement,
  { next, row }: { readonly next: string; readonly row?: string | undefined }
) => {
  const page = place.ownerDocument;
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };

  const focused = () => Option.fromNullishOr(page.activeElement);

  const isInDialog = () =>
    Option.exists(focused(), (element) => {
      const around = element.closest(dialog);

      return around !== null && !around.contains(place);
    });

  const isBehindModal = () =>
    Arr.some(
      Arr.fromIterable(page.querySelectorAll(openModal)),
      (modal) => !modal.contains(place)
    );

  const focusedHere = () =>
    Option.filter(focused(), (element) => place.contains(element)).pipe(
      Option.map((element) => ({
        element,
        around:
          row === undefined ? undefined : element.closest<HTMLElement>(row),
      }))
    );

  let last = focusedHere();

  const changes = new MutationObserver(() => {
    const gone = Option.filter(last, ({ element }) => !element.isConnected);

    if (Option.isNone(gone) || isInDialog() || isBehindModal()) {
      return;
    }

    last = Option.none();

    if (page.activeElement === page.body) {
      const { around } = gone.value;

      const target =
        around?.isConnected === true
          ? around
          : place.querySelector<HTMLElement>(next);

      target?.focus({ preventScroll: true });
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
          ({ element }) => target instanceof Node && element.contains(target)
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
 * away, the first element that fits the CSS selector `next` gets the focus. With the selector `row`, the
 * element around it gets the focus first, as long as it stays. Give it a `tabindex`. `KeepFocus` does
 * nothing if the person is somewhere else by then, or pressed on a text. If the button goes away while
 * the dialog that it opened is open or about to take the focus, the focus moves when the dialog closes.
 */
export const KeepFocus = Mount.makeStream(
  "KeepFocus",
  { args: { next: Schema.String, row: Schema.optionalKey(Schema.String) } },
  (place: HTMLElement, options) =>
    Effect.acquireRelease(
      Effect.sync(() => watch(place, options)),
      (stop) => Effect.sync(stop)
    ).pipe(Effect.andThen(Effect.never), Effect.scoped, Stream.fromEffectDrain)
);
