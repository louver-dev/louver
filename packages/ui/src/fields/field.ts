import { cn } from "cn";
import * as Arr from "effect/Array";
import * as Redacted from "effect/Redacted";
import type * as Html from "effect/ui/html/Html";
import * as Input from "effect/ui/kit/Input";

import { IconButton } from "#ui/button.ts";
import { BusyRing } from "#ui/choices/busy-ring.ts";
import { pickFrom } from "#ui/choices/pick-from.ts";
import { Icon } from "#ui/icon.ts";

import { FieldFrame, controlLook } from "./field-frame.ts";
import type { FrameOptions } from "./field-frame.ts";

export interface FieldOptions<M, R> extends FrameOptions {
  /** The input to draw, for attributes and a ref: `html.input.attr("autocomplete", "email")`. */
  readonly element?: Input.InputElement<M, R> | undefined;
}

const inputOf = <M, R>(html: Html.H<M>, options: FieldOptions<M, R>) => {
  const element: Input.InputElement<M, R> = options.element ?? html.input;

  return element.class(controlLook(options.size));
};

/** A text input with its label, its hint and its error. */
export const TextField = <M, R = never>(
  html: Html.H<M>,
  options: FieldOptions<M, R> & {
    readonly onUpdate: (value: string) => M;
    readonly value: string;
  }
) =>
  FieldFrame(html, options, (control) =>
    Input.Input(html, {
      element: control(inputOf(html, options)),
      onUpdate: ({ value }) => options.onUpdate(value),
      props: { value: options.value },
    })
  );

/** A text input with several lines, which grows with the text. With `isLow` it starts with one line, like the fields beside it. */
export const TextAreaField = <M>(
  html: Html.H<M>,
  options: FrameOptions & {
    /** The input to draw, for attributes and a ref: `html.textarea.attr("autocapitalize", "none")`. */
    readonly element?: Html.H<M>["textarea"] | undefined;
    readonly isLow?: boolean | undefined;
    readonly onUpdate: (value: string) => M;
    readonly value: string;
  }
) =>
  FieldFrame(html, options, (control) =>
    control(options.element ?? html.textarea)
      .attrs({ rows: options.isLow === true ? "1" : "2" })
      .class(
        cn(
          controlLook(options.size),
          "block field-sizing-content h-auto max-h-48 resize-y py-1.5 pointer-coarse:h-auto",
          options.isLow === true
            ? "min-h-9 supports-[field-sizing:content]:resize-none pointer-coarse:min-h-11 pointer-coarse:py-2"
            : "min-h-16"
        )
      )
      .value(options.value)
      .on("input", ({ value }) => options.onUpdate(value))
  );

/**
 * A password input with a button that shows what is typed. The caller stores `isShown`, and the
 * value stays redacted outside of the input.
 */
export const PasswordField = <M, R = never>(
  html: Html.H<M>,
  options: FieldOptions<M, R> & {
    readonly hideLabel: string;
    readonly isShown: boolean;
    readonly onShow: (isShown: boolean) => M;
    readonly onUpdate: (value: Redacted.Redacted) => M;
    readonly showLabel: string;
    readonly value: Redacted.Redacted;
  }
) =>
  FieldFrame(html, options, (control) =>
    html.div.class("relative").children(
      Input.Input(html, {
        element: control(inputOf(html, options))
          .attrs({
            autocapitalize: "none",
            autocorrect: "off",
            spellcheck: "false",
            type: options.isShown ? "text" : "password",
          })
          .class("pr-12"),
        onUpdate: ({ value }) => options.onUpdate(Redacted.make(value)),
        props: { value: Redacted.value(options.value) },
      }),
      html.div
        .class("absolute inset-y-0 right-1.5 grid place-items-center")
        .children(
          IconButton(html, {
            icon: options.isShown ? "eye-off" : "eye",
            label: options.isShown ? options.hideLabel : options.showLabel,
            onPress: options.onShow(!options.isShown),
          })
        )
    )
  );

/**
 * A choice from a short list, with the list of the system. The value is always one of `items`.
 *
 * For a choice that works at once, set `isBusy` while the change is on its way. A small ring then
 * turns in place of the arrow, and the person can pick again.
 */
export const SelectField = <M, V extends string>(
  html: Html.H<M>,
  options: FrameOptions & {
    readonly isBusy?: boolean | undefined;
    readonly items: readonly { readonly label: string; readonly value: V }[];
    readonly onPick: (value: V) => M;
    readonly value: V;
  }
) =>
  FieldFrame(html, options, (control) =>
    html.div.class("relative").children(
      control(html.select)
        .attrs({
          "aria-busy": options.isBusy === true ? "true" : undefined,
        })
        .class(cn(controlLook(options.size), "appearance-none pr-9"))
        .value(options.value)
        .on("change", ({ value }) =>
          pickFrom(options.items, options.onPick)(value)
        )
        .children(
          Arr.map(options.items, (item) =>
            html.option
              .key(item.value)
              .attr("value", item.value)
              .children(item.label)
          )
        ),
      html.span
        .class(
          "pointer-events-none absolute inset-y-0 right-2.5 grid place-items-center text-soft"
        )
        .children(
          options.isBusy === true
            ? BusyRing(html).class("size-4")
            : Icon(html, "down")
        )
    )
  );
