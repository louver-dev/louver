import { ProjectIdSchema } from "@louver/contracts/id";
import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { Notice } from "#dashboard/components/notice.ts";
import { StateFrame } from "#dashboard/components/page-state/state-frame.ts";
import { reportMissingPage } from "#dashboard/components/placeholder/missing-page.ts";
import { Drafts, hasLostDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import { Visits } from "#dashboard/flags/visits.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { segmentsHref } from "./segments-href.ts";

const MissingSegmentNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "MissingSegment",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Segment"]),
  }),
  reads: { drafts: Drafts, i18n: Texts, visits: Visits },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { params, search } = html.props.route;
    const { drafts, i18n, visits } = html.reads;
    const { text } = segmentsTexts(i18n);

    const isLost = hasLostDraft(drafts, {
      projectId: html.props.projectId,
      flagKey: params.segmentKey,
      shelf: "segments",
    });

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, {
              href: segmentsHref(visits, {
                env: search.env,
                projectKey: params.projectKey,
              }),
            }).children(text("missing.toList")),
          ],
          lead: text(isLost ? "missing.withDraft" : "missing.lead"),
          size: "page",
          title: text("missing.title"),
        }),
      ],
      size: "page",
      state: "missing",
    });
  },
});

/** Takes the place of a segment that does not exist. The server answers with the status 404. */
export const MissingSegment = MissingSegmentNoDeps.pipe(
  Component.provide(reportMissingPage)
);
