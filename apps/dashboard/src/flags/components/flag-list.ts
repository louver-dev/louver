import { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import {
  FilterMenusSchema,
  MenuChangeSchema,
  changedMenus,
  closedMenus,
  menuHandlers,
} from "#dashboard/components/filters/filter-menus.ts";
import { Page } from "#dashboard/components/page.ts";
import { toggled, withoutFilters } from "#dashboard/domain/filters.ts";
import type { FilterName } from "#dashboard/domain/filters.ts";
import { ListSearchSchema, sortedBy } from "#dashboard/domain/list-search.ts";
import type { ListSearch } from "#dashboard/domain/list-search.ts";
import { Drafts, hasDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import {
  RefreshOptions,
  optionsQuery,
} from "#dashboard/flags/queries/search-options.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { LinkSearchSchema } from "#dashboard/projects/environment-at.ts";
import { EnvironmentLinks } from "#dashboard/projects/environments/environment-links.ts";
import { ShownFlagsSchema } from "#dashboard/projects/queries/flags/list-flags.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { AppRoute, flagRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { facetsOf } from "./facets.ts";
import { FlagFilterSheet } from "./filter-sheet.ts";
import { FlagSearch } from "./flag-search.ts";
import { FlagTable, focusNextFlag } from "./flag-table.ts";
import { BeyondFilters, NoFlags, NoHits } from "./no-hits.ts";
import { Toolbar, focusCount } from "./toolbar.ts";

const Events = UiSchema.TaggedEnum({ WantedMore: {} });

const Message = UiSchema.TaggedEnum({
  ArrangedList: { search: ListSearchSchema },
  ChangedMenus: { change: MenuChangeSchema },
  FocusedFlag: { place: Schema.Natural },
  ResetFilters: { search: ListSearchSchema },
  WaitedLong: {},
  WantedMore: {},
});

const arrange = (
  route: ReturnType<typeof AppRoute.Flags>,
  search: ListSearch
) =>
  Router.patchSearch(AppRoute, route, search, { history: "push" }).pipe(
    Command.asNoop
  );

const onArrange = (next: ListSearch) => Message.ArrangedList({ search: next });

const onReset = (next: ListSearch) => Message.ResetFilters({ search: next });

const {
  onClosed,
  onClosedSheet,
  onSearch,
  onToggle,
  onToggleSheet,
  subscriptions,
} = menuHandlers((change) => Message.ChangedMenus({ change }));

const PropsSchema = Schema.Struct({
  answer: AnswerSchema,
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  linkSearch: LinkSearchSchema,
  now: Schema.Date,
  page: Schema.optional(ShownFlagsSchema),
  route: AppRoute.subset(["Flags"]),
});

/**
 * The flags of a project in one environment, with the search, the filters and the order that the
 * address says. The button for a new flag goes into the slot `create`. `page` is what the server
 * answered last, and `answer` says whether that is for this address. `environment` is the one that
 * the flags are from. Without `page` it shows nothing. `WantedMore` asks for more rows, and can come
 * several times.
 */
export const FlagList = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...FilterMenusSchema.fields,
    firstNew: Schema.optional(Schema.Natural),
  }),
  name: "FlagList",
  props: PropsSchema,
  queries: {
    maintainer: optionsQuery("maintainer"),
    tag: optionsQuery("tag"),
  },
  reads: { drafts: Drafts, i18n: Texts },
  restore: false,
  slots: ["create"],
}).make({
  subscriptions,
  init: () => closedMenus,
  update: {
    ArrangedList: (state, { search }) =>
      state.run(arrange(state.props.route, search)),
    ChangedMenus: (state, { change }) =>
      state.evolve(changedMenus(state.model, change)),
    FocusedFlag: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusNextFlag),
    ResetFilters: (state, { search }) =>
      state.run(arrange(state.props.route, search)).run(focusCount),
    WaitedLong: (state) => state.run(RefreshOptions.make()),
    WantedMore: (state) => state.emit(Events.WantedMore()),
  },
  view: (html, { firstNew, isSheetOpen, looks, open }) => {
    const { drafts, i18n } = html.reads;
    const { answer, environment, environments, now, page, route } = html.props;
    const { maintainer, tag } = html.queries;

    if (page === undefined) {
      return html.div();
    }

    if (page.total === 0) {
      return NoFlags(html, {
        create: [html.slots.create],
        i18n,
      });
    }

    const { params, search } = route;
    const { beyond, count, question } = page;

    const shared = {
      i18n,
      looks,
      onArrange,
      onSearch,
      search,
      facets: facetsOf(html, {
        i18n,
        looks,
        page,
        search,
        found: { maintainer, tag },
      }),
      onPick: (filter: FilterName, value: string) =>
        onArrange(toggled(search, filter, value)),
      onReset: onReset({ ...search, ...withoutFilters }),
    };

    const hits = {
      beyond,
      i18n,
      onReset,
      search,
      query: question.query,
    };

    return Page(html, {
      bar: [
        EnvironmentLinks(html, {
          environments,
          i18n,
          current: environment,
          hrefOf: (env) =>
            AppRoute.Flags.href({ params, search: { ...search, env } }),
        }),
        FlagFilterSheet(html, {
          ...shared,
          count,
          isOpen: isSheetOpen,
          onClosed: onClosedSheet,
          onToggle: onToggleSheet,
        }),
      ],
      children: [
        html.div
          .class(
            "@container/list isolate mx-auto max-w-360 [--bar:2.75rem] [--cols:2.125rem] pointer-coarse:[--bar:3.375rem] pointer-coarse:[--cols:2.75rem]"
          )
          .children(
            Toolbar(html, {
              ...shared,
              answered: question,
              create: [html.slots.create],
              isGrouped: page.isGrouped,
              onClear: (filter) =>
                onReset({ ...search, [filter]: withoutFilters[filter] }),
              onClosed,
              onToggle,
              open,
              shown: count,
              total: page.total,
            }),
            html.div
              .attr("aria-busy", answer === "answered" ? undefined : "true")
              .class(
                "kept-height",
                answer !== "answered" &&
                  "opacity-60 transition-opacity delay-300 duration-200"
              )
              .children(
                count > 0 &&
                  FlagTable(html, {
                    firstNew,
                    i18n,
                    now,
                    page,
                    environmentName: environment.name,
                    hasDraft: (flagId) =>
                      hasDraft(drafts, {
                        flagId,
                        environmentId: environment.id,
                        projectId: environment.projectId,
                      }),
                    hrefOf: (flagKey) =>
                      AppRoute.print(
                        flagRoute({
                          ...params,
                          flagKey,
                          search: { ...search, ...html.props.linkSearch },
                        })
                      ),
                    onFocus: (place) => Message.FocusedFlag({ place }),
                    onMore: Message.WantedMore(),
                    onSort: (column) =>
                      onArrange({ ...search, ...sortedBy(search, column) }),
                  }),
                count > 0 && beyond > 0 && BeyondFilters(html, hits),
                count === 0 &&
                  NoHits(html, { ...hits, environmentName: environment.name })
              )
          ),
        RetriedSearch(html, {
          onRetry: Message.WaitedLong(),
          results: [maintainer, tag],
        }),
      ],
      isFlush: true,
      search: [FlagSearch(html, { props: { best: page.best, answer, route } })],
      title: i18n.text("flags.title"),
    });
  },
});
