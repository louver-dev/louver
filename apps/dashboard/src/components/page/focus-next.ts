import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";

const started = new WeakSet<typeof Router.Router.Service>();

const openMenu = '[aria-haspopup="menu"][aria-expanded="true"]';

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

    if (isNext && element.ownerDocument.querySelector(openMenu) === null) {
      const field = element.querySelector<HTMLElement>("[autofocus]");

      (field ?? element).focus({ preventScroll: true });
    }

    started.add(router);

    return Component.noop;
  })
);
