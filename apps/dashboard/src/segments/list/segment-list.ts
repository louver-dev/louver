import { isSearch } from "@louver/contracts/list/search";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { ListSearch } from "#dashboard/components/filters/list-search.ts";
import { Page } from "#dashboard/components/page.ts";
import { Drafts, hasDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import { LinkSearchSchema } from "#dashboard/projects/environment-at.ts";
import { EnvironmentLinks } from "#dashboard/projects/environment-links.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged-list.ts";
import { ShownSegmentsSchema } from "#dashboard/projects/queries/segments/list-segments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import {
  NoSegmentFound,
  NoSegments,
  SegmentTable,
  focusNextSegment,
} from "./segment-table.ts";

const Events = UiSchema.TaggedEnum({ WantedMore: {} });

const Message = UiSchema.TaggedEnum({
  FocusedSegment: { place: Schema.Natural },
  TypedQuery: { query: Schema.String },
  WantedMore: {},
});

const SearchInput = Html.ref("SegmentSearch", "input");

/**
 * The segments of a project with who is in them in one environment, and the search that the address
 * has. The button for a new segment goes into the slot `create`. `page` is what the server answered
 * last, and `answer` says whether that is for this address. `environment` is the one that the segments
 * are from. Without `page` it shows nothing. `WantedMore` asks for more rows, and can come several
 * times.
 */
export const SegmentList = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ firstNew: Schema.optional(Schema.Natural) }),
  name: "SegmentList",
  props: Schema.Struct({
    answer: AnswerSchema,
    environment: EnvironmentSchema,
    environments: Schema.Array(EnvironmentSchema),
    linkSearch: LinkSearchSchema,
    now: Schema.Date,
    page: Schema.optional(ShownSegmentsSchema),
    route: AppRoute.subset(["Segments"]),
  }),
  reads: { drafts: Drafts, i18n: Texts },
  slots: ["create"],
}).make({
  init: () => ({}),
  update: {
    FocusedSegment: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusNextSegment),
    TypedQuery: (state, { query }) => {
      const next = state.run(
        Router.patchSearch(AppRoute, state.props.route, { query }).pipe(
          Command.asNoop
        )
      );

      return Str.isEmpty(query)
        ? next.run(
            HtmlCommand.Focus.make({ ref: SearchInput }).pipe(Command.asNoop)
          )
        : next;
    },
    WantedMore: (state) => state.emit(Events.WantedMore()),
  },
  view: (html, { firstNew }) => {
    const { answer, environment, environments, now, page, route } = html.props;
    const { drafts, i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const { params, search } = route;

    if (page === undefined) {
      return html.div();
    }

    const { count, question, total } = page;

    if (total === 0) {
      return NoSegments(html, { create: [html.slots.create], i18n });
    }

    return Page(html, {
      bar: [
        EnvironmentLinks(html, {
          environments,
          i18n,
          current: environment,
          hrefOf: (env) =>
            AppRoute.Segments.href({ params, search: { ...search, env } }),
        }),
      ],
      children: [
        html.div.class("max-w-230").children(
          html.div
            .class("mb-4 flex flex-wrap items-center gap-x-4 gap-y-3")
            .children(
              ListSearch(html, {
                i18n,
                label: text("list.search"),
                onUpdate: (query) => Message.TypedQuery({ query }),
                ref: SearchInput,
                value: search.query,
              }),
              html.p
                .attr("role", "status")
                .class("me-auto text-soft tabular-nums")
                .children(
                  isSearch(question.query)
                    ? text("countOf", {
                        count: total,
                        shown: i18n.number(count),
                      })
                    : text("count", { count: total })
                ),
              html.slots.create
            ),
          html.div
            .attr("aria-busy", answer === "answered" ? undefined : "true")
            .class(
              answer !== "answered" &&
                "opacity-60 transition-opacity delay-300 duration-200"
            )
            .children(
              count === 0
                ? NoSegmentFound(html, {
                    i18n,
                    onClear: Message.TypedQuery({ query: "" }),
                    query: question.query,
                  })
                : SegmentTable(html, {
                    firstNew,
                    i18n,
                    now,
                    page,
                    environmentName: environment.name,
                    hasDraft: (segmentId) =>
                      hasDraft(drafts, {
                        segmentId,
                        environmentId: environment.id,
                        projectId: environment.projectId,
                      }),
                    hrefOf: (segmentKey) =>
                      AppRoute.Segment.href({
                        params: { ...params, segmentKey },
                        search: html.props.linkSearch,
                      }),
                    onFocus: (place) => Message.FocusedSegment({ place }),
                    onMore: Message.WantedMore(),
                  })
            )
        ),
      ],
      title: text("title"),
    });
  },
});
