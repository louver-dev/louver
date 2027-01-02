import { Dialog } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/**
 * Asks before the user loses something. `confirm` is the text of the button that goes on.
 *
 * Leave it open while the change runs, so that the user can try again if it fails.
 */
export const Question = <M, C extends View.Children<M> = []>(
  html: Html.H<M>,
  options: {
    /** Stands between the text and the buttons, for example something else to decide. */
    readonly children?: C | undefined;
    readonly confirm: string;
    readonly i18n: Translator;
    readonly isBusy?: boolean | undefined;
    /** Leave it out for a change that takes something away. */
    readonly isDanger?: boolean | undefined;
    readonly isOpen: boolean;
    readonly onConfirm: M;
    readonly onToggle: (isOpen: boolean) => M;
    /** Why the change did not work. */
    readonly problem?: string | undefined;
    readonly text: string;
    readonly title: string;
  }
) => {
  const { i18n } = options;

  return Dialog(html, {
    children: (close) => [
      options.children !== undefined &&
        html.div.class("mt-4").children(options.children),
      ErrorText(html).class("mt-3").children(options.problem),
      DialogButtons(html, {
        close,
        i18n,
        confirm: options.confirm,
        isBusy: options.isBusy ?? false,
        isDanger: options.isDanger ?? true,
        onPress: options.onConfirm,
        variant: "framed",
      }),
    ],
    description: options.text,
    isOpen: options.isOpen,
    isQuestion: true,
    onToggle: options.onToggle,
    title: options.title,
  });
};
