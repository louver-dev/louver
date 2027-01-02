import * as Schema from "effect/Schema";

import { draftParts } from "#dashboard/flags/drafts/draft-parts.ts";
import { MembersPart } from "#dashboard/segments/members/members-part.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";

import { SegmentHistory } from "./segment-history.ts";

/** The members, the uses or the history of a segment in an environment, with the draft of the person. */
export const SegmentParts = draftParts({
  adminsOnly: (html, i18n, environment) =>
    segmentsTexts(i18n).rich(
      "rights",
      { environment: (name) => html.bdi.children(name) },
      { environment }
    ),
  editor: (html, options) => MembersPart(html, options),
  extra: Schema.Struct({}),
  history: SegmentHistory,
  look: "max-w-230 pt-5",
  name: "SegmentParts",
  noVersion: (html, i18n, environment) =>
    segmentsTexts(i18n).rich(
      "history.empty",
      { environment: (name) => html.bdi.children(name) },
      { environment }
    ),
});
