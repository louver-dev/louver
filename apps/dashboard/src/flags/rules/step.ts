import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

/** The columns of the list of rules: the place, who it fits, and what they get. */
export const stepColumns =
  "grid grid-cols-[3.25rem_minmax(0,1fr)_16.5rem] @max-2xl/rules:grid-cols-[2.5rem_minmax(0,1fr)]";

/** One row in the list of rules. Where there is little room, what people get stands below. */
export const Step = <
  M,
  S extends View.Children<M>,
  W extends View.Children<M>,
  G extends View.Children<M>,
  B extends View.Children<M> = never,
>(
  html: Html.H<M>,
  options: {
    /** Something under the whole row, such as the fields of an open rule. */
    readonly below?: B | undefined;
    /** The list item to draw, for a list whose rows can move. */
    readonly element?:
      | Html.Element<M, never, Html.EventsOf<"li">, HTMLLIElement, "li">
      | undefined;
    readonly gets: G;
    /** The name of the part with what people get, for screen readers. */
    readonly getsLabel: string;
    readonly key: string;
    readonly sign: S;
    readonly who: W;
  }
) => {
  const { below, element, gets, getsLabel, key, sign, who } = options;

  return (element ?? html.li.key(key))
    .class(stepColumns, "border-b border-line")
    .children(
      html.div
        .class(
          "flex h-12 items-center justify-end pe-3.5 @max-2xl/rules:pe-1 text-soft tabular-nums [&_svg]:size-4"
        )
        .children(sign),
      html.div
        .class("py-3.5 pe-3 text-pretty wrap-anywhere @max-2xl/rules:pb-1")
        .children(who),
      html.div
        .attrs({ "aria-label": getsLabel, role: "group" })
        .class(
          "py-2 ps-7 pe-4 @max-2xl/rules:col-start-2 @max-2xl/rules:ps-0 @max-2xl/rules:pt-0"
        )
        .children(gets),
      below !== undefined &&
        html.div
          .class(
            "col-span-full border-t border-line bg-sunk px-4 py-4 tablet:ps-13"
          )
          .children(below)
    );
};
