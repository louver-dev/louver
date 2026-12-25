import type * as Html from "effect/ui/html/Html";
import type * as Input from "effect/ui/kit/Input";

import { IconButton } from "./button.ts";
import { Icon } from "./icon.ts";

/**
 * A text input for a search. `label` is its name for screen readers and its placeholder.
 *
 * With `clear` it has a button that empties it as soon as it has a text. `shortcut` shows the key
 * that leads here while the input is empty. The caller listens for the key.
 */
export const SearchField = <M, R = never>(
  html: Html.H<M>,
  options: {
    readonly clear?:
      | { readonly label: string; readonly onPress: M }
      | undefined;
    /** The input to draw, for attributes and a ref: `html.input.id("search")`. */
    readonly element?: Input.InputElement<M, R> | undefined;
    readonly label: string;
    readonly onUpdate: (value: string) => M;
    readonly shortcut?: string | undefined;
    readonly value: string;
  }
) => {
  const { clear, label, shortcut, value } = options;

  const input: Input.InputElement<M, R> = options.element ?? html.input;

  return html.div
    .class("relative flex min-w-0 items-center text-soft")
    .children(
      html.span
        .class("pointer-events-none absolute start-2.25")
        .children(Icon(html, "search")),
      input
        .attrs({
          "aria-label": label,
          autocomplete: "off",
          placeholder: label,
          spellcheck: "false",
          type: "search",
        })
        .class(
          "peer h-9 w-full min-w-0 appearance-none rounded-md border border-field bg-panel px-8.5 text-ellipsis text-ink outline-offset-0 focus-visible:border-ink focus-visible:outline-3 focus-visible:outline-ink/10 pointer-coarse:h-11 pointer-coarse:text-md [&::-webkit-search-cancel-button]:hidden"
        )
        .value(value)
        .on("input", ({ value: next }) => options.onUpdate(next)),
      value === "" &&
        shortcut !== undefined &&
        html.kbd
          .attr("aria-hidden", "true")
          .class(
            "pointer-events-none absolute end-2 grid h-5 min-w-5 place-items-center rounded-sm border border-edge px-1.25 font-sans text-[0.75rem] peer-focus:hidden max-tablet:hidden pointer-coarse:hidden"
          )
          .children(shortcut),
      value !== "" &&
        clear !== undefined &&
        html.div.class("absolute end-0.5 pointer-coarse:end-0").children(
          IconButton(html, {
            icon: "close",
            label: clear.label,
            onPress: clear.onPress,
          })
        )
    );
};
