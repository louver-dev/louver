import * as Effect from "effect/Effect";
import * as Component from "effect/ui/Component";
import type * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";

const FocusHeading = Mount.make("FocusHeading", {}, (heading: HTMLElement) =>
  Effect.map(Router.Router, (router) => {
    if (router.location().action !== "initial") {
      heading.focus({ preventScroll: true });
    }

    return Component.noop;
  })
);

/** The title of a page. After a page change it has the focus, so that a screen reader starts there. */
export const PageHeading = <M>(html: Html.H<M>) =>
  html.h1.attr("tabindex", "-1").onMount(FocusHeading());
