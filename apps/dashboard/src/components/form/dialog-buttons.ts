import { Button } from "@louver/ui/button";
import type { Look } from "@louver/ui/button";
import { DialogActions } from "@louver/ui/dialog";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

import { BusyStatus } from "./busy-status.ts";

/** The end of a `Dialog`: the button that closes it, and the button that goes on. Without `onPress`, that button sends the form around it. */
export const DialogButtons = <M>(
  html: Html.H<M>,
  options: {
    /** The text of the button that closes the dialog. */
    readonly cancel?: string | undefined;
    /** The part from `children` of the `Dialog`. */
    readonly close: Parameters<typeof Button<M>>[1]["element"];
    readonly confirm: string;
    readonly i18n: Translator;
    /** Whether the person cannot go on yet, because the dialog still waits for something. The dialog says why. */
    readonly isBlocked?: boolean | undefined;
    readonly isBusy: boolean;
    /** Marks a change that takes something away. */
    readonly isDanger?: boolean | undefined;
    readonly onPress?: M | undefined;
    readonly variant?: Look["variant"];
  }
) => {
  const {
    i18n,
    isBlocked = false,
    isBusy,
    isDanger,
    onPress,
    variant = isDanger === true ? "framed" : "primary",
  } = options;

  return DialogActions(html).children(
    BusyStatus(html, { i18n, isBusy }),
    Button(html, { element: options.close }).children(
      options.cancel ?? i18n.text("question.cancel")
    ),
    Button(html, {
      isDanger,
      onPress,
      variant,
      busy: isBusy || isBlocked,
      type: onPress === undefined ? "submit" : "button",
    }).children(options.confirm)
  );
};
