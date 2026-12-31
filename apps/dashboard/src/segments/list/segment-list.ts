import { isMatch, isSearch } from "@louver/contracts/list/search";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import { SearchField } from "@louver/ui/search-field";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Page } from "#dashboard/components/page.ts";
import { Drafts, hasDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { EnvironmentLinks } from "#dashboard/projects/environment-links.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { CreateSegment } from "./create-segment.ts";
import { NoSegmentFound, NoSegments, SegmentTable } from "./segment-table.ts";

const Message = UiSchema.TaggedEnum({ TypedQuery: { query: Schema.String } });

const SearchInput = Html.ref("SegmentSearch", "input");

/** The segments of a project with who is in them in one environment, and the search that the address has. */
export const SegmentList = Html.component({
  children: ({ props: { environment, rights, route, segments } }) => ({
    create: Component.child(CreateSegment, {
      props: { projectId: environment.projectId, rights, route, segments },
    }),
  }),
  message: Message,
  model: Schema.Struct({}),
  name: "SegmentList",
  props: Schema.Struct({
    environment: EnvironmentSchema,
    environments: Schema.Array(EnvironmentSchema),
    now: Schema.Date,
    people: Schema.Array(OtherUserSchema),
    rights: RightsSchema,
    route: AppRoute.subset(["Segments"]),
    segments: Schema.Array(ListedSegmentSchema),
  }),
  reads: { drafts: Drafts, i18n: Texts },
}).make({
  init: () => ({}),
  update: {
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
  },
  view: (html) => {
    const { environment, environments, now, people } = html.props;
    const { route, segments } = html.props;
    const { drafts, i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const { params, search } = route;
    const { projectId } = environment;

    const create = html.children.create();

    if (Arr.isReadonlyArrayEmpty(segments)) {
      return NoSegments(html, { create: [create], i18n });
    }

    const fits = isMatch(search.query);

    const shown = Arr.filter(segments, ({ description, key, name }) =>
      fits(Arr.join([name, key, description], " "))
    );

    const count = isSearch(search.query)
      ? text("countOf", {
          count: segments.length,
          shown: i18n.number(shown.length),
        })
      : text("count", { count: segments.length });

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
              html.search
                .class(
                  "max-w-85 min-w-45 flex-1 max-tablet:max-w-none max-tablet:flex-[1_0_100%]"
                )
                .children(
                  SearchField(html, {
                    clear: {
                      label: i18n.text("flags.searchClear"),
                      onPress: Message.TypedQuery({ query: "" }),
                    },
                    element: html.input.ref(SearchInput).attrs({
                      autocapitalize: "none",
                      autocorrect: "off",
                      enterkeyhint: "search",
                    }),
                    label: text("list.search"),
                    onUpdate: (query) => Message.TypedQuery({ query }),
                    value: search.query,
                  })
                ),
              html.p
                .attr("role", "status")
                .class("me-auto text-soft tabular-nums")
                .children(count),
              create
            ),
          Arr.isReadonlyArrayEmpty(shown)
            ? NoSegmentFound(html, {
                i18n,
                onClear: Message.TypedQuery({ query: "" }),
                query: search.query,
              })
            : SegmentTable(html, {
                environment,
                i18n,
                now,
                hasDraft: ({ id }) =>
                  hasDraft(drafts, {
                    projectId,
                    environmentId: environment.id,
                    segmentId: id,
                  }),
                hrefOf: (segmentKey) =>
                  AppRoute.Segment.href({
                    params: { ...params, segmentKey },
                    search: Struct.pick(search, ["env"]),
                  }),
                personOf: nameOf(people, i18n),
                segments: shown,
              })
        ),
      ],
      title: text("title"),
    });
  },
});
