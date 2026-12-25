import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { Notice } from "../../components/notice.ts";
import { StateFrame } from "../../components/page-state/state-frame.ts";
import { reportMissingPage } from "../../components/placeholder/missing-page.ts";
import { Drafts, hasLostDraft } from "../../flag-config/drafts/drafts.ts";
import { AppRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { Visits, listHref } from "../visits.ts";

const MissingFlagNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "MissingFlag",
  props: Schema.Struct({
    projectId: EnvironmentSchema.fields.projectId,
    route: AppRoute.subset(["Flag"]),
  }),
  reads: { drafts: Drafts, i18n: Texts, visits: Visits },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { drafts, i18n, visits } = html.reads;
    const { projectId, route } = html.props;
    const { params, search } = route;
    const flag = { flagKey: params.flagKey, projectId };

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, {
              href: listHref(visits, {
                env: search.env,
                projectKey: params.projectKey,
              }),
            }).children(i18n.text("flag.missing.toList")),
          ],
          lead: i18n.text(
            hasLostDraft(drafts, flag)
              ? "flag.missing.withDraft"
              : "flag.missing.lead"
          ),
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
