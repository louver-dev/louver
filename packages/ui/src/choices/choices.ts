import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { Icon } from "#ui/icon.ts";
import { NearEnd } from "#ui/near-end.ts";

import { AtTop } from "./at-top.ts";

/** An option that a person can pick, alone or beside others. */
export interface Choice<S> {
  /** How much there is of it. An option with 0 is soft, but it still works. */
  readonly count?: string | undefined;
  readonly isEmpty?: boolean | undefined;
  readonly isPicked: boolean;
  readonly label: string;
  /** Stands behind the label, in soft. */
  readonly note?: string | undefined;
  /** A small picture before the label. */
  readonly sign?: S | undefined;
  readonly value: string;
}

const Texts = <M, S extends View.Content<M>>(
  html: Html.H<M>,
  { count, isEmpty, label, note, sign }: Choice<S>
) => [
  sign,
  html.span
    .class("min-w-0 wrap-anywhere", isEmpty === true && "text-soft")
    .children(
      label,
      note !== undefined &&
        html.span.class("text-sm text-soft").children(` ${note}`)
    ),
  count !== undefined &&
    html.span
      .class("ms-auto font-normal text-soft tabular-nums")
      .children(` ${count}`),
];

const CheckBox = <M>(
  html: Html.H<M>,
  options: {
    readonly isDisabled?: boolean | undefined;
    readonly isPicked: boolean;
    readonly onPick: M | (() => M);
  }
) =>
  html.span.class("relative grid size-4 flex-none place-items-center").children(
    html.input
      .attr("type", "checkbox")
      .class(
        "peer size-4 cursor-pointer appearance-none rounded-xs border border-field bg-panel outline-none checked:border-ink checked:bg-ink forced-colors:appearance-auto"
      )
      .checked(options.isPicked)
      .attr("disabled", options.isDisabled === true ? "" : undefined)
      .on("change", options.onPick),
    html.span
      .class(
        "pointer-events-none absolute hidden text-on-primary peer-checked:block forced-colors:hidden! *:[svg]:size-3.5 *:[svg]:line-bold"
      )
      .children(Icon(html, "check"))
  );

/** One option to switch on or off, with a hint below it. */
export const Check = <M>(
  html: Html.H<M>,
  options: {
    readonly hint: string;
    /** For a time in which the answer cannot change. */
    readonly isDisabled?: boolean | undefined;
    readonly isPicked: boolean;
    readonly label: string;
    readonly onPick: M;
  }
) =>
  html.label
    .class(
      "flex cursor-pointer gap-2.5 rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-ink"
    )
    .children(
      html.span
        .class("grid h-lh flex-none place-items-center")
        .children(CheckBox(html, options)),
      html.span.children(
        html.span.class("block font-semibold").children(options.label),
        html.span.class("text-soft").children(` ${options.hint}`)
      )
    );

/** A list of options with a check mark each, one below the other. A long list can load in parts: then `onMore` runs when the person comes near the end of the `items`. */
export const CheckList = <M, S extends View.Content<M> = never>(
  html: Html.H<M>,
  options: {
    readonly items: readonly Choice<S>[];
    /** Leave it out if there are no more. */
    readonly onMore?: M | undefined;
    readonly onPick: (value: string) => M;
    /** What the person looks for. The list goes to its top when it changes. */
    readonly search?: string | undefined;
  }
) => {
  const { items, onMore, onPick, search } = options;

  return html.div
    .class("max-h-[min(21rem,60dvh)] overflow-y-auto overscroll-contain")
    .children(
      search !== undefined && AtTop(html, `top ${search}`),
      html.div.class("relative").children(
        html.ul.children(
          Arr.map(items, (item) =>
            html.li.key(item.value).children(
              html.label
                .class(
                  "flex min-h-8 cursor-pointer items-center gap-2.25 rounded-sm px-2 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink hover:bg-press pointer-coarse:min-h-11"
                )
                .children(
                  CheckBox(html, {
                    isPicked: item.isPicked,
                    onPick: () => onPick(item.value),
                  }),
                  Texts(html, item)
                )
            )
          )
        ),
        onMore !== undefined &&
          NearEnd(html, { key: `more ${items.length}`, onMore })
      )
    );
};

/**
 * A question with its options side by side. A person can pick several, or only one if you pass
 * `name`, which no other question on the page has.
 */
export const Choices = <
  M,
  S extends View.Content<M> = never,
  C extends View.Children<M> = [],
>(
  html: Html.H<M>,
  options: {
    /** Stands between the label and the options, for example a search for one of them. */
    readonly children?: C | undefined;
    /** For options below a text that says the same. Screen readers still read the label. */
    readonly isLabelHidden?: boolean | undefined;
    readonly items: readonly Choice<S>[];
    readonly label: string;
    readonly name?: string | undefined;
    readonly onPick: (value: string) => M;
  }
) =>
  html.fieldset.class("min-w-0").children(
    html.legend
      .class(options.isLabelHidden === true ? "sr-only" : "mb-2 font-semibold")
      .children(options.label),
    options.children,
    html.div.class("flex flex-wrap gap-1.5").children(
      Arr.map(options.items, (item) =>
        html.label
          .key(item.value)
          .class(
            "relative flex min-h-8 cursor-pointer items-center gap-1.75 rounded-md border border-field bg-panel px-2.75 has-checked:border-ink has-checked:bg-sunk has-checked:font-semibold has-checked:inset-ring has-checked:inset-ring-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink pointer-coarse:min-h-11"
          )
          .children(
            html.input
              .attrs({
                name: options.name,
                type: options.name === undefined ? "checkbox" : "radio",
              })
              .class(
                "absolute inset-0 size-full cursor-pointer appearance-none outline-none forced-colors:static forced-colors:size-4 forced-colors:appearance-auto"
              )
              .checked(item.isPicked)
              .on("change", () => options.onPick(item.value)),
            Texts(html, item)
          )
      )
    )
  );
