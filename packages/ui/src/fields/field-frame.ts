import { cn } from "cn";
import type * as Html from "effect/ui/html/Html";
import * as KitField from "effect/ui/kit/Field";
import type * as View from "effect/ui/View";

import { TextLink } from "#ui/links/text-link.ts";

/** What every field has around its control. */
export interface FrameOptions {
  /** What is wrong with the value. It marks the field as invalid. */
  readonly error?: string | undefined;
  /** What the value has to be, beside the label. */
  readonly hint?: string | undefined;
  /** For a field below a heading that says the same. Screen readers still read the label. */
  readonly isLabelHidden?: boolean | undefined;
  /** Two fields in one view need different keys. */
  readonly key: string;
  readonly label: string;
  /** Advice on the value, below the control. Keep it empty while there is none, so that screen readers say it as soon as it comes. */
  readonly note?: string;
  /** A page that helps with the advice. The link stands behind the `note`. */
  readonly noteLink?:
    | { readonly href: string; readonly text: string }
    | undefined;
  /** `large` fits a form that has the page for itself. It keeps a line free for the error, so nothing moves. */
  readonly size?: "large" | "normal" | undefined;
}

/** Makes an element the control of a field: with its label, its hint and its error. */
export type ControlPart = View.Part<
  | keyof Pick<HTMLElementTagNameMap, "button" | "select">
  | keyof Pick<HTMLElementTagNameMap, "input" | "textarea">,
  []
>;

/** The look of a control in a field. */
export const controlLook = (size?: FrameOptions["size"]) =>
  cn(
    "h-9 w-full rounded-md border border-field bg-panel px-2.5 pointer-coarse:h-11 pointer-coarse:text-md",
    size === "large" && "h-11.5 px-3 text-md pointer-coarse:h-11.5",
    "outline-offset-0 focus-visible:border-ink focus-visible:outline-3 focus-visible:outline-ink/10",
    "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger/15"
  );

/** The label, the hint and the error of a field around the control that `draw` makes. */
export const FieldFrame = <M, R, C extends View.Content<M, R>>(
  html: Html.H<M>,
  options: FrameOptions,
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
          options.note !== undefined &&
            html.div
              .attr("role", "status")
              .children(
                options.note !== "" &&
                  html.p
                    .class("pt-1.5 text-sm text-pretty text-soft")
                    .children(
                      options.note,
                      options.noteLink !== undefined && [
                        " ",
                        TextLink(html, options.noteLink).children(
                          options.noteLink.text
                        ),
                      ]
                    )
              ),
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
