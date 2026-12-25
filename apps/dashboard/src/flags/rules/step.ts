import { Icon } from "@louver/ui/icon";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { Translator } from "../../i18n.ts";

/** The columns of the list of rules: the place, who it fits, and what they get. */
export const stepColumns =
  "grid grid-cols-[3.25rem_minmax(0,1fr)_16.5rem] @max-2xl/rules:grid-cols-[2.5rem_minmax(0,1fr)]";

/** The name of the row for everybody that no rule fits. The row of a rule has the id of the rule. */
export const everybodyRow = "everybody";

/** The name of the row for the exceptions of a kind that get the same variant. */
export const targetRow = ({
  kind,
  variant,
}: {
  readonly kind: string;
  readonly variant: string;
}) => `target ${kind} ${variant}`;

/** What `Step` says about its row when it is the one that decided about an answer. */
export const decides = (
  i18n: Translator,
  deciding: Option.Option<string>,
  row: string
) => (Option.contains(deciding, row) ? i18n.text("check.decides") : undefined);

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
    /** Lights the row up and says why, such as "Decides". */
    readonly decides?: string | undefined;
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
  const {
    below,
    decides: verdict,
    element,
    gets,
    getsLabel,
    key,
    sign,
    who,
  } = options;

  return (element ?? html.li.key(key))
    .class(
      stepColumns,
      "border-b border-line",
      verdict !== undefined && "bg-sky/12"
    )
    .children(
      html.div
        .class(
          "flex h-12 items-center justify-end pe-3.5 @max-2xl/rules:pe-1 text-soft tabular-nums [&_svg]:size-4"
        )
        .children(sign),
      html.div
        .class(
          "flex flex-wrap items-start gap-x-3 gap-y-1 py-3.5 pe-3 @max-2xl/rules:pb-1"
        )
        .children(
          html.div
            .class("min-w-0 flex-1 text-pretty wrap-anywhere")
            .children(who),
          verdict !== undefined &&
            html.span
              .class(
                "inline-flex flex-none items-center gap-1 text-sm/5 font-semibold [&_svg]:size-4"
              )
              .children(Icon(html, "check"), verdict)
        ),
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
