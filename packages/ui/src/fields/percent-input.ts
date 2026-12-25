import type * as Html from "effect/ui/html/Html";
import * as Input from "effect/ui/kit/Input";

/**
 * A small field for a percent, with the sign inside. The value is the text that the person writes,
 * so it can also be wrong. `label` is its name for screen readers, and `errorId` is the id of the
 * element that says what is wrong. Pass `element` for attributes, events and a ref on the input.
 */
export const PercentInput = <M, R = never>(
  html: Html.H<M>,
  options: {
    readonly element?: Input.InputElement<M, R> | undefined;
    readonly errorId?: string | undefined;
    readonly key: string;
    readonly label: string;
    readonly onUpdate: (text: string) => M;
    readonly value: string;
  }
) => {
  const { errorId, key, label, onUpdate, value } = options;
  const element: Input.InputElement<M, R> = options.element ?? html.input;

  return html.span
    .key(key)
    .class("relative flex-none")
    .children(
      Input.Input(html, {
        element: element
          .attrs({
            "aria-describedby": errorId,
            "aria-invalid": `${errorId !== undefined}`,
            "aria-label": label,
            autocomplete: "off",
            inputmode: "decimal",
            type: "text",
          })
          .class(
            "h-7 w-23 rounded-sm border border-field bg-panel ps-2 pe-6.5 text-end tabular-nums outline-offset-0 focus-visible:border-ink focus-visible:outline-3 focus-visible:outline-ink/10 aria-invalid:border-danger pointer-coarse:h-11 pointer-coarse:text-md"
          ),
        onUpdate: (event) => onUpdate(event.value),
        props: { value },
      }),
      html.span
        .attr("aria-hidden", "true")
        .class(
          "pointer-events-none absolute inset-y-0 end-2 grid place-items-center text-soft"
        )
        .children("%")
    );
};
