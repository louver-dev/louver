import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Entrance } from "../components/entrance/entrance.ts";
import { Notice } from "../components/notice.ts";
import { reportMissingPage } from "../components/placeholder/missing-page.ts";
import { Texts } from "../i18n.ts";
import { AppRoute } from "../routes.ts";

const NotFoundPageNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "NotFoundPage",
  props: Schema.Struct({ isInWorkspace: Schema.Boolean }),
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("notFound.title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { i18n } = html.reads;

    const notice = Notice(html, {
      action: [
        LinkButton(html, { href: AppRoute.Home.href() }).children(
          i18n.text("notFound.toStart")
        ),
      ],
      lead: i18n.text("notFound.lead"),
      title: i18n.text("notFound.title"),
    });

    return html.props.isInWorkspace
      ? html.div.class("mx-auto max-w-120 px-6 py-[18vh]").children(notice)
      : Entrance(html, { children: [notice], stage: "closed" });
  },
});

/**
 * Says that the page does not exist, with the status 404. `isInWorkspace` keeps the navigation, for
 * an address that exists but not for this user.
 */
export const NotFoundPage = NotFoundPageNoDeps.pipe(
  Component.provide(reportMissingPage)
);
