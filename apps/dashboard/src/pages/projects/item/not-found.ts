import { ProjectIdSchema } from "@louver/contracts/id";
import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { Notice } from "#dashboard/components/notice.ts";
import { StateFrame } from "#dashboard/components/page-state/state-frame.ts";
import { reportMissingPage } from "#dashboard/components/placeholder/missing-page.ts";
import { Drafts, hasDraftFor } from "#dashboard/flag-config/drafts/drafts.ts";
import { ItemRoute } from "#dashboard/flag-config/page-address.ts";
import { Visits, listHref } from "#dashboard/flags/visits.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const NotFoundNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "NotFound",
  props: Schema.Struct({ projectId: ProjectIdSchema, route: ItemRoute }),
  reads: { drafts: Drafts, i18n: Texts, visits: Visits },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { drafts, i18n, visits } = html.reads;
    const { projectId, route } = html.props;

    const isLost = hasDraftFor(
      drafts,
      ItemRoute.match(route, {
        Flag: ({ params }) => ({ projectId, flagKey: params.flagKey }),
        Segment: ({ params }) => ({
          projectId,
          flagKey: params.segmentKey,
          shelf: "segments" as const,
        }),
      })
    );

    const lead = isLost ? "withDraft" : "lead";

    const texts = ItemRoute.match(route, {
      Flag: () => ({
        lead: i18n.text(`flag.missing.${lead}`),
        title: i18n.text("flag.missing.title"),
        toList: i18n.text("flag.missing.toList"),
      }),
      Segment: () => {
        const { text } = segmentsTexts(i18n);

        return {
          lead: text(`missing.${lead}`),
          title: text("missing.title"),
          toList: text("missing.toList"),
        };
      },
    });

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, { href: listHref(visits, route) }).children(
              texts.toList
            ),
          ],
          lead: texts.lead,
          size: "page",
          title: texts.title,
        }),
      ],
      size: "page",
      state: "missing",
    });
  },
});

/** Takes the place of a flag or a segment that does not exist. The server answers with the status 404. */
export const NotFound = NotFoundNoDeps.pipe(
  Component.provide(reportMissingPage)
);
