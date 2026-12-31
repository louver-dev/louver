import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Struct from "effect/Struct";

import { searchInEnvironment } from "#dashboard/flags/history/linked-revision.ts";
import { GetSegment } from "#dashboard/projects/queries/segments/get-segment.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { DeleteSegment } from "#dashboard/segments/details/delete-segment.ts";
import { MissingSegment } from "#dashboard/segments/page/missing-segment.ts";
import { SegmentView } from "#dashboard/segments/page/segment-view.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";

import { itemPage } from "./item/item-page.ts";

/** The page of the segment in the address. */
export const SegmentPage = itemPage({
  alsoStale: [],
  deleteText: (i18n) => segmentsTexts(i18n).text("delete.open"),
  hrefOf: ({ params, search }, env) =>
    AppRoute.Segment.href({ params, search: searchInEnvironment(search, env) }),
  item: ListedSegmentSchema,
  itemOf: (answer) =>
    Predicate.isTagged(answer, "Segment")
      ? Option.some(answer.segment)
      : Option.none(),
  keyOf: ({ params }) => params.segmentKey,
  listOf: ({ params, search }) =>
    AppRoute.Segments({
      params: Struct.pick(params, ["projectKey"]),
      search: { ...Struct.pick(search, ["env"]), query: "" },
    }),
  missing: (html, props) => MissingSegment(html, { props }),
  name: "SegmentPage",
  query: GetSegment,
  question: (html, { onEmit, props }) =>
    DeleteSegment(html, {
      onEmit,
      props: {
        ...Struct.pick(props, ["environments", "isOpen"]),
        projectKey: props.route.params.projectKey,
        segment: props.item,
      },
    }),
  route: AppRoute.subset(["Segment"]),
  texts: (i18n) => {
    const { text } = segmentsTexts(i18n);

    return {
      lead: text("noEnvironment"),
      listTitle: text("title"),
      title: text("one"),
    };
  },
  view: (html, { props: { item, ...props }, slots }) =>
    SegmentView(html, { props: { ...props, segment: item }, slots }),
});
