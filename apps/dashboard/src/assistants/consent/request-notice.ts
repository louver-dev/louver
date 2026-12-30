import { LinkButton } from "@louver/ui/button";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { Entrance } from "#dashboard/components/entrance/entrance.ts";
import { Notice } from "#dashboard/components/notice.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const NoticeElement = Html.ref("RequestNotice", "div");

/** Focuses the notice. Run it when the notice replaces the buttons, so that screen readers read it. */
export const focusNotice = HtmlCommand.focus(
  NoticeElement,
  () => Component.noop
);

/** The page after the answer to an assistant, or for a request that does not work any more. */
export const RequestNotice = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly outcome: "allowed" | "lost" | "refused";
  }
) => {
  const { i18n, outcome } = options;

  return Entrance(html, {
    children: [
      html.div
        .ref(NoticeElement)
        .attr("tabindex", "-1")
        .class("outline-none")
        .children(
          Notice(html, {
            action: [
              LinkButton(html, { href: AppRoute.Assistants.href() }).children(
                i18n.text("requestNotice.toAssistants")
              ),
            ],
            lead: i18n.text(`requestNotice.${outcome}Lead`),
            title: i18n.text(`requestNotice.${outcome}`),
          })
        ),
    ],
    stage: outcome === "lost" ? "closed" : "rest",
  });
};
