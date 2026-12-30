import type { FlagState } from "@louver/contracts/flag/serving";
import type * as Html from "effect/ui/html/Html";

const ring = "M14.25 8a6.25 6.25 0 1 1-12.5 0 6.25 6.25 0 0 1 12.5 0Z";

const signs = {
  new: { dashes: "2.45 2.45", ring: "stroke-mark" },
  off: { ring: "stroke-mark" },
  on: { mark: "m5 8.3 2.1 2.1L11.2 6", ring: "fill-green stroke-green" },
  partial: { half: "M8 4.25a3.75 3.75 0 0 1 0 7.5Z", ring: "stroke-green" },
};

/** The sign for what a flag does in an environment. Screen readers skip it, so write the state beside it. */
export const StateIcon = <M>(html: Html.H<M>, state: FlagState) => {
  const sign: {
    readonly dashes?: string;
    readonly half?: string;
    readonly mark?: string;
    readonly ring: string;
  } = signs[state];

  return html.svg
    .class("size-3.5 flex-none")
    .attrs({
      "aria-hidden": "true",
      fill: "none",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "stroke-width": "1.5",
      viewBox: "0 0 16 16",
    })
    .children(
      html.path
        .class(sign.ring)
        .attr("d", ring)
        .attr("stroke-dasharray", sign.dashes),
      sign.half !== undefined &&
        html.path.class("fill-green").attr("d", sign.half),
      sign.mark !== undefined &&
        html.path.class("stroke-panel").attr("d", sign.mark)
    );
};
