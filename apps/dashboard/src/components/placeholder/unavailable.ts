import { Button } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../i18n.ts";
import { Notice } from "../notice.ts";

/** Says that the server does not answer, with a button that tries again. */
export const Unavailable = <M>(
  html: Html.H<M>,
  options: { readonly i18n: Translator; readonly onRetry: M }
) =>
  Notice(html, {
    action: [
      Button(html, { onPress: options.onRetry }).children(
        options.i18n.text("unavailable.retry")
      ),
    ],
    lead: options.i18n.text("unavailable.lead"),
    title: options.i18n.text("unavailable.title"),
  });
