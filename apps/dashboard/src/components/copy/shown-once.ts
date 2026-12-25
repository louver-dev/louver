import { Button } from "@louver/ui/button";
import { CopyLine } from "@louver/ui/copy-line";
import { DialogActions } from "@louver/ui/dialog";
import * as Option from "effect/Option";
import type * as Redacted from "effect/Redacted";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import { copyTexts } from "./copy-texts.ts";

const hidden = "••••••••••••";

/**
 * What a dialog shows after it made a secret or a link that nobody can read again: the text with a
 * button that copies it and has the focus, and the button that closes the dialog. Pass `isLocked`
 * to the `Dialog`, so that a press beside it does not lose the secret.
 *
 * Forget the secret when the dialog closes. Without a `secret`, dots stand in its place while the
 * dialog goes away.
 */
export const ShownOnce = <M>(
  html: Html.H<M>,
  options: {
    /** The part from `children` of the `Dialog`. */
    readonly close: Parameters<typeof Button<M>>[1]["element"];
    /** Says that the person sees it only now, and what to do without it. */
    readonly hint: string;
    readonly i18n: Translator;
    readonly id: string;
    readonly label: string;
    readonly secret: Option.Option<Redacted.Redacted>;
  }
) => {
  const { close, hint, i18n, id, label, secret } = options;

  return html.div.class("mt-4").children(
    CopyLine(html, {
      props: {
        hint,
        id,
        label,
        startsFocused: true,
        texts: copyTexts(i18n),
        value: Option.getOrElse(secret, () => hidden),
      },
    }),
    DialogActions(html).children(
      Button(html, { element: close, variant: "primary" }).children(
        i18n.text("copy.done")
      )
    )
  );
};
