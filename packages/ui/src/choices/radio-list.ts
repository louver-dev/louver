import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

/**
 * A question of which a person picks one answer. The answers stand below each other, each with a
 * hint that says what it means. `name` is one that no other question on the page has.
 */
export const RadioList = <M, V extends string>(
  html: Html.H<M>,
  options: {
    readonly items: readonly {
      readonly hint: string;
      readonly label: string;
      readonly value: V;
    }[];
    readonly label: string;
    readonly name: string;
    readonly onPick: (value: V) => M;
    readonly value: V;
  }
) => {
  const { items, label, name, onPick, value } = options;

  return html.fieldset.class("min-w-0").children(
    html.legend.class("mb-2 font-semibold").children(label),
    html.div
      .class("grid divide-y divide-line rounded-md border border-field")
      .children(
        Arr.map(items, (item) =>
          html.label
            .key(item.value)
            .class(
              "flex cursor-pointer gap-2.5 px-3 py-2.5 first:rounded-t-md last:rounded-b-md has-checked:bg-sunk has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink"
            )
            .children(
              html.span
                .class("grid h-lh flex-none place-items-center")
                .children(
                  html.input
                    .attrs({ name, type: "radio", value: item.value })
                    .class(
                      "size-4 cursor-pointer appearance-none rounded-full border border-field bg-panel outline-none checked:border-5 checked:border-ink forced-colors:appearance-auto"
                    )
                    .checked(item.value === value)
                    .on("change", onPick(item.value))
                ),
              html.span.children(
                html.span.class("block font-semibold").children(item.label),
                html.span.class("text-soft").children(` ${item.hint}`)
              )
            )
        )
      )
  );
};
