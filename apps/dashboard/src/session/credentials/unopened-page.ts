import { LinkButton } from "@louver/ui/button";
import type * as Html from "effect/ui/html/Html";

import { Entrance } from "#dashboard/components/entrance/entrance.ts";
import { Notice } from "#dashboard/components/notice.ts";
import { FocusNext } from "#dashboard/components/page/focus-next.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Takes the place of the form if the page after a sign-in does not open, and has a link to `href` that loads it again. */
export const UnopenedPage = <M>(
  html: Html.H<M>,
  { href, i18n }: { readonly href: string; readonly i18n: Translator }
) =>
  Entrance(html, {
    children: [
      html.div
        .onMount(FocusNext())
        .attr("tabindex", "-1")
        .class("outline-none")
        .children(
          Notice(html, {
            action: [
              LinkButton(html, { href })
                .attr("rel", "external")
                .children(i18n.text("unavailable.retry")),
            ],
            lead: i18n.text("unavailable.connection"),
            title: i18n.text("unavailable.title"),
          })
        ),
    ],
    stage: "closed",
  });
