import type * as Html from "effect/ui/html/Html";

/**
 * A key that a person can press here: `KeyHint(html).children("Enter")`. Screen readers skip it, and
 * it is hidden where people use a finger.
 */
export const KeyHint = <M>(html: Html.H<M>) =>
  html.kbd
    .attr("aria-hidden", "true")
    .class(
      "inline-grid h-5 min-w-5 place-items-center rounded-sm border border-edge px-1.25 font-sans text-xs text-soft pointer-coarse:hidden!"
    );
