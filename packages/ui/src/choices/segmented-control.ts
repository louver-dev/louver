import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import * as ToggleGroup from "effect/ui/kit/ToggleGroup";

/**
 * A few choices in one row, where one of them is always on. It is for a choice that works at once,
 * without a form. `label` names the group for screen readers. The arrow keys move between the
 * choices, and Enter or Space picks one.
 */
export const SegmentedControl = <M, V extends string>(
  html: Html.H<M>,
  options: {
    readonly items: readonly {
      readonly label: string;
      /** The language of the label, if it is not the one of the page. */
      readonly lang?: string | undefined;
      readonly value: V;
    }[];
    readonly key?: string | undefined;
    readonly label: string;
    readonly onPick: (value: V) => M;
    readonly value: V;
  }
) => {
  const { items, label, onPick, value } = options;

  return ToggleGroup.ToggleGroup(html, {
    key: options.key,
    onEmit: (toggled) =>
      Fn.pipe(
        items,
        Arr.findFirst((item) => Arr.contains(toggled.value, item.value)),
        Option.map((item) => onPick(item.value)),
        Option.getOrUndefined
      ),
    props: {
      items: Arr.map(items, (item) => ({ value: item.value })),
      value: [value],
    },
    view: (group) =>
      group
        .root(html.div)
        .attr("aria-label", label)
        .class("inline-flex rounded-md border border-edge bg-sunk p-0.5")
        .children(
          Arr.map(items, (item) =>
            group
              .item({ element: html.button, value: item.value })
              .attr("lang", item.lang)
              .class(
                "min-h-7 rounded-sm px-2.75 text-soft hover:text-ink aria-pressed:bg-panel aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:ring aria-pressed:ring-edge dark:aria-pressed:bg-press pointer-coarse:min-h-11"
              )
              .children(item.label)
          )
        ),
  });
};
