import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";

const started = new WeakSet<typeof Router.Router.Service>();

const openMenu = '[aria-haspopup="menu"][aria-expanded="true"]';

const inUse = 'input, textarea, [role="dialog"], [role="dialog"] *';

const hasOpenMenu = ({ ownerDocument }: HTMLElement) =>
  ownerDocument.querySelector(openMenu) !== null;

/**
 * Gives an element the focus when it takes the place of another page or part, so that a screen
 * reader starts there. In a form, its field with `autofocus` gets the focus, because the browser
 * follows that attribute only once in a document. The first page of the browser keeps the focus as
 * it is. A menu that somebody opened in the meantime keeps the focus too, because it closes without
 * it.
 */
export const FocusNext = Mount.make("FocusNext", {}, (element: HTMLElement) =>
  Effect.map(Router.Router, (router) => {
    const isNext =
      started.has(router) || router.location().action !== "initial";

    if (isNext && !hasOpenMenu(element)) {
      const field = element.querySelector<HTMLElement>("[autofocus]");

      (field ?? element).focus({ preventScroll: true });
    }

    started.add(router);

    return Component.noop;
  })
);

/**
 * Gives an element the focus because the address leads to it, also on the first page of the browser.
 * It scrolls there, but not after Back or Forward, where the page returns to its old place. A field
 * or an open filter that somebody uses in the meantime keeps the focus.
 */
export const FocusLinked = Mount.make(
  "FocusLinked",
  {},
  (element: HTMLElement) =>
    Effect.map(Router.Router, (router) => {
      const { activeElement } = element.ownerDocument;
      const isInUse = activeElement?.matches(inUse) === true;

      if (!isInUse && !hasOpenMenu(element)) {
        element.focus({ preventScroll: router.location().action === "pop" });
      }

      return Component.noop;
    })
);

/** Gives an element the focus when it takes the place of the link that the person pressed. */
export const FocusIfLost = Mount.make(
  "FocusIfLost",
  {},
  (element: HTMLElement) =>
    Effect.map(Router.Router, (router) => {
      const { activeElement, body } = element.ownerDocument;

      if (router.location().action !== "initial" && activeElement === body) {
        element.focus({ preventScroll: true });
      }

      return Component.noop;
    })
);
