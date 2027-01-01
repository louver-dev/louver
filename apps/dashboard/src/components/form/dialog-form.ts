import type { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import { Form } from "@louver/ui/form";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import type { Translator } from "#dashboard/texts/i18n.ts";

import { DialogButtons } from "./dialog-buttons.ts";

/**
 * The form inside a `Dialog`: its fields, what went wrong, the button that closes the dialog, and
 * the button that sends the form.
 */
export const DialogForm = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: {
    readonly children: C;
    /** The part from `children` of the `Dialog`. */
    readonly close: Parameters<typeof Button<M>>[1]["element"];
    /** For `focusInvalid`, after the server found an error in a field. */
    readonly formRef?: Renderer.Ref<HTMLFormElement> | undefined;
    readonly i18n: Translator;
    /** Whether the person cannot send the form yet, because it still waits for something. The form says why. */
    readonly isBlocked?: boolean | undefined;
    readonly isBusy: boolean;
    /** Marks a form that takes something away for good. */
    readonly isDanger?: boolean | undefined;
    readonly onSubmit: M;
    readonly problem: string | undefined;
    readonly submit: string;
  }
) => {
  const { formRef, i18n, isDanger, problem } = options;

  return Form(html, {
    children: [
      html.div.class("grid gap-4").children(options.children),
      ErrorText(html).children(problem),
      DialogButtons(html, {
        i18n,
        isDanger,
        close: options.close,
        confirm: options.submit,
        isBlocked: options.isBlocked,
        isBusy: options.isBusy,
      }),
    ],
    element: (formRef === undefined ? html.form : html.form.ref(formRef))
      .attr("novalidate", "")
      .class("mt-4 grid gap-4"),
    onSubmit: options.onSubmit,
  });
};

/** For `onPropsChange` of a component with a `Dialog`: gives `message` each time the dialog opens. */
export const whenOpened =
  <M>(message: () => M) =>
  (
    { isOpen }: { readonly isOpen: boolean },
    previous: { readonly isOpen: boolean }
  ) =>
    isOpen && !previous.isOpen ? message() : undefined;
