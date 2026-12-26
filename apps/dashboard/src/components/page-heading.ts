import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";

const started = new WeakSet<typeof Router.Router.Service>();

const FocusHeading = Mount.make("FocusHeading", {}, (heading: HTMLElement) =>
  Effect.map(Router.Router, (router) => {
    if (started.has(router) || router.location().action !== "initial") {
      heading.focus({ preventScroll: true });
    }

    started.add(router);

    return Component.noop;
  })
);

/**
 * The title of a page. When it takes the place of another one, it gets the focus, so that a screen
 * reader starts there: after a page change, or when the page says that something is gone.
 */
export const PageHeading = <M>(html: Html.H<M>) =>
  html.h1.attr("tabindex", "-1").onMount(FocusHeading());
