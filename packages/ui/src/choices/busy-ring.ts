import type * as Html from "effect/ui/html/Html";

/** A small ring that turns while a change is on its way. It waits a moment, so that a quick answer shows nothing. */
export const BusyRing = <M>(html: Html.H<M>) =>
  html.span
    .attr("aria-hidden", "true")
    .class(
      "block animate-spin rounded-full border-2 border-current border-t-transparent transition-opacity delay-150 duration-140 starting:opacity-0 motion-reduce:animate-none"
    );
