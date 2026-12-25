import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { Notice } from "../../components/notice.ts";
import { StateFrame } from "../../components/page-state/state-frame.ts";
import { reportMissingPage } from "../../components/placeholder/missing-page.ts";
import { Texts } from "../../i18n.ts";
import { AppRoute } from "../../routes.ts";
import { LastList, listHref } from "../last-list.ts";

const MissingFlagNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "MissingFlag",
  props: Schema.Struct({ route: AppRoute.subset(["Flag"]) }),
  reads: { i18n: Texts, lastList: LastList },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { i18n, lastList } = html.reads;
    const { params, search } = html.props.route;

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, {
              href: listHref(lastList, {
                env: search.env,
                projectKey: params.projectKey,
              }),
            }).children(i18n.text("flag.missing.toList")),
          ],
          lead: i18n.text("flag.missing.lead"),
          size: "page",
          title: i18n.text("flag.missing.title"),
        }),
      ],
      size: "page",
      state: "missing",
    });
  },
});

/**
 * Takes the place of a flag that does not exist, or that somebody deletes while its page is open.
 * The server answers with the status 404.
 */
export const MissingFlag = MissingFlagNoDeps.pipe(
  Component.provide(reportMissingPage)
);
