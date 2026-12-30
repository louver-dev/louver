import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Tells a screen reader that a button works, where the page has no other text about it. Draw it next to the `busy` button at all times, because a screen reader reads only what changes in it. */
export const BusyStatus = <M>(
  html: Html.H<M>,
  { i18n, isBusy }: { readonly i18n: Translator; readonly isBusy: boolean }
) =>
  html.p
    .attr("role", "status")
    .class("sr-only")
    .children(isBusy && i18n.text("question.running"));
