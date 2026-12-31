import { ListSegments } from "#dashboard/projects/queries/segments/list-segments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { CreateSegment } from "#dashboard/segments/list/create-segment.ts";
import { SegmentList } from "#dashboard/segments/list/segment-list.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";

import { listPage } from "./list-page.ts";

/** The list of the segments of a project. */
export const SegmentsPage = listPage({
  alsoStale: [],
  create: CreateSegment,
  hrefOf: ({ params, search }, env) =>
    AppRoute.Segments.href({ params, search: { ...search, env } }),
  kind: "segment",
  list: (html, options) => SegmentList(html, options),
  name: "SegmentsPage",
  query: ListSegments,
  questionOf: (_, question) => question,
  route: AppRoute.subset(["Segments"]),
  texts: (i18n) => {
    const { text } = segmentsTexts(i18n);

    return { lead: text("noEnvironment"), title: text("title") };
  },
});
