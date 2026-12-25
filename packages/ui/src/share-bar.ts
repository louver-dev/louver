import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import type * as Html from "effect/ui/html/Html";

const fills = {
  green: "fill-green",
  rust: "fill-rust",
  sky: "fill-sky",
};

export interface SharePart {
  /** From 0 to 1. */
  readonly share: number;
  readonly tone: keyof typeof fills;
}

const signs = {
  green: "bg-green",
  rust: "bg-rust",
  sky: "bg-sky",
  stone: "border-[1.5px] border-mark",
};

/**
 * A small square in the tone of a part, for the names beside a `ShareBar`. `stone` stands for the
 * rest. Screen readers skip it.
 */
export const ShareSign = <M>(html: Html.H<M>, tone: keyof typeof signs) =>
  html.span
    .attr("aria-hidden", "true")
    .class("inline-block size-2.5 flex-none rounded-[3px]", signs[tone]);

/**
 * A thin bar that shows how a whole is divided. What the parts leave open stays gray. Screen
 * readers skip it, so write the shares beside it. The place around it gives the width.
 */
export const ShareBar = <M>(
  html: Html.H<M>,
  options: { readonly parts: readonly SharePart[] }
) => {
  const starts = Arr.scan(options.parts, 0, (start, { share }) =>
    Num.sum(start, share)
  );

  return html.svg
    .class("block h-1.5 w-full rounded-full bg-stone")
    .attrs({
      "aria-hidden": "true",
      preserveAspectRatio: "none",
      viewBox: "0 0 1 1",
    })
    .children(
      Arr.map(
        Arr.zip(options.parts, starts),
        ([{ share, tone }, start], index) =>
          html.path
            .key(`part-${index}`)
            .class(fills[tone])
            .attr("d", `M${start} 0h${share}v1H${start}z`)
      ),
      Arr.map(
        Arr.filter(Arr.drop(starts, 1), (end) => end < 1),
        (end, index) =>
          html.path
            .key(`end-${index}`)
            .class(
              "stroke-page stroke-[1.5px] [vector-effect:non-scaling-stroke]"
            )
            .attr("d", `M${end} 0v1`)
      )
    );
};
