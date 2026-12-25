import { ProjectIdSchema } from "@louver/contracts/id";
import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { Notice } from "../../components/notice.ts";
import { StateFrame } from "../../components/page-state/state-frame.ts";
import { reportMissingPage } from "../../components/placeholder/missing-page.ts";
import { Drafts, hasLostDraft } from "../../flag-config/drafts/drafts.ts";
import { AppRoute } from "../../routes.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";

const MissingSegmentNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "MissingSegment",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Segment"]),
  }),
  reads: { drafts: Drafts, i18n: Texts },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { drafts, i18n } = html.reads;
    const { projectId, route } = html.props;
    const { text } = segmentsTexts(i18n);

    const isLost = hasLostDraft(drafts, {
      projectId,
      flagKey: route.params.segmentKey,
      shelf: "segments",
    });

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, {
              href: AppRoute.Segments.href({
                params: Struct.pick(route.params, ["projectKey"]),
                search: Struct.pick(route.search, ["env"]),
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
