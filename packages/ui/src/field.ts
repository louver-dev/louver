import { cn } from "cn";
import * as Redacted from "effect/Redacted";
import type * as Html from "effect/ui/html/Html";
import * as KitField from "effect/ui/kit/Field";
import * as Input from "effect/ui/kit/Input";
import type * as View from "effect/ui/View";

import { IconButton } from "./button.ts";

export interface FieldOptions<M, R> {
  /** The input to draw, for attributes and a ref: `html.input.attr("autocomplete", "email")`. */
  readonly element?: Input.InputElement<M, R> | undefined;
  /** What is wrong with the value. It marks the field as invalid. */
  readonly error?: string | undefined;
  /** What the value has to be, beside the label. */
  readonly hint?: string | undefined;
  /** Two fields in one view need different keys. */
  readonly key: string;
  readonly label: string;
  /** `large` fits a form that has the page for itself. It keeps a line free for the error, so nothing moves. */
  readonly size?: "large" | "normal" | undefined;
}

type Control<M, R> = Input.InputElement<M, R>;

const Frame = <M, R, C extends View.Content<M, R>>(
  html: Html.H<M>,
  options: FieldOptions<M, R>,
  draw: (control: Control<M, R>) => C
) => {
  const isInvalid = options.error !== undefined;
  const large = options.size === "large";

  const element: Control<M, R> = options.element ?? html.input;

  return KitField.Field(html, {
    key: options.key,
    props: { described: options.hint !== undefined, invalid: isInvalid },
    view: (field) =>
      field.root(html.div).children(
        html.div
          .class("mb-1.5 flex flex-wrap justify-between gap-x-3")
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
        draw(
          field
            .control(element)
            .attr("aria-invalid", `${isInvalid}`)
            .class(
              cn(
                "h-9 w-full rounded-md border border-field bg-panel px-2.5 pointer-coarse:h-11 pointer-coarse:text-md",
                large && "h-11.5 px-3 text-md pointer-coarse:h-11.5",
                "outline-offset-0 focus-visible:border-ink focus-visible:outline-3 focus-visible:outline-ink/10",
                "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger/15"
              )
            )
        ),
        html.div
          .class(large && "min-h-7.5")
          .children(
            field
              .error(html.p)
              ?.class("pt-1.5 text-sm text-danger")
              .children(options.error)
          )
      ),
  });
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
      element: control,
      onUpdate: ({ value }) => options.onUpdate(value),
      props: { value: options.value },
    })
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
        element: control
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
