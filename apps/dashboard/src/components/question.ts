import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../texts/i18n.ts";

/**
 * Asks before the user loses something. `confirm` is the text of the button that goes on.
 *
 * Leave it open while the change runs, so that the user can try again if it fails.
 */
export const Question = <M>(
  html: Html.H<M>,
  options: {
    readonly confirm: string;
    readonly hasFailed?: boolean | undefined;
    readonly i18n: Translator;
    readonly isBusy?: boolean | undefined;
    /** Leave it out for a change that takes something away. */
    readonly isDanger?: boolean | undefined;
    readonly isOpen: boolean;
    readonly onConfirm: M;
    readonly onToggle: (isOpen: boolean) => M;
    /** Why the change did not work. For a server that does not answer, `hasFailed` is enough. */
    readonly problem?: string | undefined;
    readonly text: string;
    readonly title: string;
  }
) => {
  const { i18n } = options;

  return Dialog(html, {
    children: (close) => [
      html.p
        .attr("role", "alert")
        .class("text-danger not-empty:mt-3")
        .children(
          options.problem ??
            (options.hasFailed === true && i18n.text("form.unavailable"))
        ),
      DialogActions(html).children(
        Button(html, { element: close }).children(i18n.text("question.cancel")),
        Button(html, {
          busy: options.isBusy,
          isDanger: options.isDanger ?? true,
          onPress: options.onConfirm,
        }).children(options.confirm)
      ),
    ],
    description: options.text,
    isOpen: options.isOpen,
    isQuestion: true,
    onToggle: options.onToggle,
    title: options.title,
  });
};
