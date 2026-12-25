import type * as Html from "effect/ui/html/Html";

/**
 * The mark of Louver as a small sign of its state, in the color of the text around it. Set the size
 * with a class, from 16 to 40 px. Screen readers skip it.
 */
export const LouverMark = <M>(
  html: Html.H<M>,
  state: "error" | "loading" | "missing"
) =>
  html.svg
    .class("louver-mark size-4.5 flex-none")
    .attrs({
      "aria-hidden": "true",
      "data-state": state,
      fill: "currentColor",
      viewBox: "0 0 30 32",
    })
    .children(
      html.path.attr("d", "M2 7 28 1v6L2 13z"),
      html.path.attr("d", "M2 16 28 10v6L2 22z"),
      html.path.attr("d", "M2 25 28 19v6L2 31z")
    );
