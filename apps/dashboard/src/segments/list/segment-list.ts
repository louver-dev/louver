import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { UserSchema } from "@louver/contracts/user/user";
import { SearchField } from "@louver/ui/search-field";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Page } from "../../components/page.ts";
import { Empty } from "../../components/placeholder/empty.ts";
import { isMatch, isSearch } from "../../domain/search.ts";
import { Drafts, hasDraft } from "../../flag-config/drafts/drafts.ts";
import { RightsSchema } from "../../projects/can-edit.ts";
import { EnvironmentLinks } from "../../projects/environment-links.ts";
import { nameOf } from "../../projects/name-of.ts";
import { AppRoute } from "../../routes.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { CreateSegment } from "./create-segment.ts";
import { NoHits, SegmentTable } from "./segment-table.ts";

const Message = UiSchema.TaggedEnum({ Typed: { query: Schema.String } });

const SearchInput = Html.ref("SegmentSearch", "input");

/** The segments of a project with who is in them in one environment, and the search that the address has. */
export const SegmentList = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "SegmentList",
  props: Schema.Struct({
    environment: EnvironmentSchema,
    environments: Schema.Array(EnvironmentSchema),
    now: Schema.Date,
    people: Schema.Array(UserSchema),
    rights: RightsSchema,
    route: AppRoute.subset(["Segments"]),
    segments: Schema.Array(SegmentOverviewSchema),
  }),
  reads: { drafts: Drafts, i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    Typed: (state, { query }) => {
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
    const { rights, route, segments } = html.props;
    const { drafts, i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const { params, search } = route;
    const { projectId } = environment;

    const create = CreateSegment(html, {
      props: { projectId, rights, route, segments },
    });

    if (Arr.isReadonlyArrayEmpty(segments)) {
      return Page(html, {
        children: [
          Empty(html, {
            action: [create],
            lead: text("list.none"),
            title: text("list.noneTitle"),
          }),
        ],
        title: text("title"),
      });
    }

    const shown = Arr.filter(segments, ({ description, key, name }) =>
      isMatch(Arr.join([name, key, description], " "), search.query)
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
                      onPress: Message.Typed({ query: "" }),
                    },
                    element: html.input.ref(SearchInput).attrs({
                      autocapitalize: "none",
                      autocorrect: "off",
                      enterkeyhint: "search",
                    }),
                    label: text("list.search"),
                    onUpdate: (query) => Message.Typed({ query }),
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
            ? NoHits(html, {
                i18n,
                onClear: Message.Typed({ query: "" }),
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
