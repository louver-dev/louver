import type * as Html from "effect/ui/html/Html";
import type * as Input from "effect/ui/kit/Input";

import { IconButton } from "../button.ts";
import { Icon } from "../icon.ts";

export interface SearchOptions<M> {
  /** A button that empties the input as soon as it has a text. */
  readonly clear?: { readonly label: string; readonly onPress: M } | undefined;
  /** The name of the input for screen readers, and its placeholder. */
  readonly label: string;
  /** The key that leads to the input. It shows while the input is empty. The caller listens for it. */
  readonly shortcut?: string | undefined;
  readonly value: string;
}

/** Gives the input of a search its look, for a control that brings its own input. */
export const SearchFrame = <M, R = never>(
  html: Html.H<M>,
  input: Input.InputElement<M, R>,
  { clear, label, shortcut, value }: SearchOptions<M>
) =>
  html.div.class("relative flex min-w-0 items-center text-soft").children(
    html.span
      .class("pointer-events-none absolute start-2.25")
      .children(Icon(html, "search")),
    input
      .attrs({ "aria-label": label, placeholder: label })
      .class(
        "peer h-9 w-full min-w-0 appearance-none rounded-md border border-field bg-panel px-8.5 text-ellipsis text-ink outline-offset-0 focus-visible:border-ink focus-visible:outline-3 focus-visible:outline-ink/10 pointer-coarse:h-11 pointer-coarse:text-md [&::-webkit-search-cancel-button]:hidden"
      ),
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

/** A text input for a search that changes what is on the page. */
export const SearchField = <M, R = never>(
  html: Html.H<M>,
  options: SearchOptions<M> & {
    /** The input to draw, for attributes and a ref: `html.input.id("search")`. */
    readonly element?: Input.InputElement<M, R> | undefined;
    readonly onUpdate: (value: string) => M;
  }
) => {
  const input: Input.InputElement<M, R> = options.element ?? html.input;

  return SearchFrame(
    html,
    input
      .attrs({ autocomplete: "off", spellcheck: "false", type: "search" })
      .value(options.value)
      .on("input", ({ value }) => options.onUpdate(value)),
    options
  );
};
