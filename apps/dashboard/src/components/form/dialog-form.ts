import { Button } from "@louver/ui/button";
import { DialogActions } from "@louver/ui/dialog";
import { Form } from "@louver/ui/form";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import type * as View from "effect/ui/View";

import type { Translator } from "../../texts/i18n.ts";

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
      html.p
        .attr("role", "alert")
        .class("text-danger empty:hidden")
        .children(problem),
      DialogActions(html).children(
        Button(html, { element: options.close }).children(
          i18n.text("question.cancel")
        ),
        Button(html, {
          isDanger,
          busy: options.isBusy,
          type: "submit",
          variant: isDanger === true ? "framed" : "primary",
        }).children(options.submit)
      ),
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
