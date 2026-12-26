import { cn } from "cn";
import * as Arr from "effect/Array";
import * as Redacted from "effect/Redacted";
import type * as Html from "effect/ui/html/Html";
import * as KitField from "effect/ui/kit/Field";
import * as Input from "effect/ui/kit/Input";
import type * as View from "effect/ui/View";

import { IconButton } from "../button.ts";
import { BusyRing } from "../choices/busy-ring.ts";
import { pickFrom } from "../choices/pick-from.ts";
import { Icon } from "../icon.ts";

/** What every field has around its control. */
export interface FieldFrame {
  /** What is wrong with the value. It marks the field as invalid. */
  readonly error?: string | undefined;
  /** What the value has to be, beside the label. */
  readonly hint?: string | undefined;
  /** For a field below a heading that says the same. Screen readers still read the label. */
  readonly isLabelHidden?: boolean | undefined;
  /** Two fields in one view need different keys. */
  readonly key: string;
  readonly label: string;
  /** `large` fits a form that has the page for itself. It keeps a line free for the error, so nothing moves. */
  readonly size?: "large" | "normal" | undefined;
}

export interface FieldOptions<M, R> extends FieldFrame {
  /** The input to draw, for attributes and a ref: `html.input.attr("autocomplete", "email")`. */
  readonly element?: Input.InputElement<M, R> | undefined;
}

type TypingTag = "input" | "textarea";

type PressingTag = "button" | "select";

type ControlPart = View.Part<PressingTag | TypingTag, []>;

const controlLook = (size: FieldFrame["size"]) =>
  cn(
    "h-9 w-full rounded-md border border-field bg-panel px-2.5 pointer-coarse:h-11 pointer-coarse:text-md",
    size === "large" && "h-11.5 px-3 text-md pointer-coarse:h-11.5",
    "outline-offset-0 focus-visible:border-ink focus-visible:outline-3 focus-visible:outline-ink/10",
    "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger/15"
  );

const Frame = <M, R, C extends View.Content<M, R>>(
  html: Html.H<M>,
  options: FieldFrame,
  draw: (control: ControlPart) => C
) =>
  KitField.Field(html, {
    key: options.key,
    props: {
      described: options.hint !== undefined,
      invalid: options.error !== undefined,
    },
    view: (field) =>
      field
        .root(html.div)
        .children(
          html.div
            .class(
              "mb-1.5 flex flex-wrap justify-between gap-x-3",
              options.isLabelHidden === true && "sr-only"
            )
            .children(
              field
                .label(html.label)
                .class("font-semibold")
                .children(options.label),
              options.hint !== undefined &&
                field
                  .description(html.span)
                  .class("text-soft")
                  .children(options.hint)
            ),
          draw(field.control),
          html.div
            .class(options.size === "large" && "min-h-7.5")
            .children(
              field
                .error(html.p)
                ?.class("pt-1.5 text-sm text-danger")
                .children(options.error)
            )
        ),
  });

const validity = ({ error }: FieldFrame) => ({
  "aria-invalid": `${error !== undefined}` as const,
});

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
  Frame(html, options, (control) =>
    Input.Input(html, {
      element: control(inputOf(html, options)).attrs(validity(options)),
      onUpdate: ({ value }) => options.onUpdate(value),
      props: { value: options.value },
    })
  );

/** A text input with several lines, which grows with the text. With `isLow` it starts with one line, like the fields beside it. */
export const TextAreaField = <M>(
  html: Html.H<M>,
  options: FieldFrame & {
    /** The input to draw, for attributes and a ref: `html.textarea.attr("autocapitalize", "none")`. */
    readonly element?: Html.H<M>["textarea"] | undefined;
    readonly isLow?: boolean | undefined;
    readonly onUpdate: (value: string) => M;
    readonly value: string;
  }
) =>
  Frame(html, options, (control) =>
    control(options.element ?? html.textarea)
      .attrs({ ...validity(options), rows: options.isLow === true ? "1" : "2" })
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
  Frame(html, options, (control) =>
    html.div.class("relative").children(
      Input.Input(html, {
        element: control(inputOf(html, options))
          .attrs({
            ...validity(options),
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
  options: FieldFrame & {
    readonly isBusy?: boolean | undefined;
    readonly items: readonly { readonly label: string; readonly value: V }[];
    readonly onPick: (value: V) => M;
    readonly value: V;
  }
) =>
  Frame(html, options, (control) =>
    html.div.class("relative").children(
      control(html.select)
        .attrs({
          ...validity(options),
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
