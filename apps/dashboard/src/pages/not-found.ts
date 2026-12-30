import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Notice } from "#dashboard/components/notice.ts";
import {
  SizeSchema,
  StateFrame,
} from "#dashboard/components/page-state/state-frame.ts";
import { reportMissingPage } from "#dashboard/components/placeholder/missing-page.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const NotFoundPageNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "NotFoundPage",
  props: Schema.Struct({ size: SizeSchema }),
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("notFound.title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { size } = html.props;
    const { i18n } = html.reads;

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, { href: AppRoute.Home.href() }).children(
              i18n.text("notFound.toStart")
            ),
          ],
          lead: i18n.text("notFound.lead"),
          title: i18n.text("notFound.title"),
          size,
        }),
      ],
      state: "missing",
      size,
    });
  },
});

/**
 * Says that the page does not exist, with the status 404. Use the size `page` beside the navigation,
 * for a project, a flag or a page that this user cannot see or that nobody made.
 */
export const NotFoundPage = NotFoundPageNoDeps.pipe(
  Component.provide(reportMissingPage)
);
