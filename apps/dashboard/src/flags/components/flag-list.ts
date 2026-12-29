import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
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
} from "../../components/filters/filter-menus.ts";
import { Page } from "../../components/page.ts";
import { toggled, withoutFilters } from "../../domain/filters.ts";
import type { FilterName } from "../../domain/filters.ts";
import { listFlags } from "../../domain/flag-list.ts";
import { ListSearchSchema, sortedBy } from "../../domain/list-search.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import { Drafts, hasDraft } from "../../flag-config/drafts/drafts.ts";
import { EnvironmentLinks } from "../../projects/environment-links.ts";
import { nameOf } from "../../projects/name-of.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { facetsOf } from "./facets.ts";
import { FlagFilterSheet } from "./filter-sheet.ts";
import { FlagSearch } from "./flag-search.ts";
import {
  DrawnFlagsSchema,
  FlagTable,
  firstFlags,
  focusNextFlag,
  moreFlags,
} from "./flag-table.ts";
import { BeyondFilters, NoFlags, NoHits } from "./no-hits.ts";
import { Toolbar, focusCount } from "./toolbar.ts";

const Message = UiSchema.TaggedEnum({
  ArrangedList: { search: ListSearchSchema },
  ChangedMenus: { change: MenuChangeSchema },
  NearedEnd: { isNear: Schema.Boolean },
  PressedMore: {},
  ResetFilters: { search: ListSearchSchema },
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

const { onSearch, onToggle, onToggleSheet } = menuHandlers((change) =>
  Message.ChangedMenus({ change })
);

/**
 * The flags of a project in one environment, with the search, the filters and the order that the
 * address says. The button for a new flag goes into the slot `create`. Without `flags` it shows
 * nothing, and keeps what the person had open until they are there.
 */
export const FlagList = Html.component({
  message: Message,
  model: Schema.Struct({
    ...FilterMenusSchema.fields,
    drawn: DrawnFlagsSchema,
  }),
  name: "FlagList",
  props: Schema.Struct({
    environment: EnvironmentSchema,
    environments: Schema.Array(EnvironmentSchema),
    flags: FlagOverviewSchema.pipe(Schema.Array, Schema.UndefinedOr),
    now: Schema.Date,
    people: Schema.Array(OtherUserSchema),
    route: AppRoute.subset(["Flags"]),
  }),
  reads: { drafts: Drafts, i18n: Texts },
  slots: ["create"],
}).make({
  init: () => ({ ...closedMenus, drawn: firstFlags }),
  update: {
    ArrangedList: (state, { search }) =>
      state.run(arrange(state.props.route, search)),
    ChangedMenus: (state, { change }) =>
      state.evolve(changedMenus(state.model, change)),
    NearedEnd: (state, { isNear }) =>
      isNear
        ? state.evolve({
            drawn: moreFlags(state.model.drawn, state.props.route.search.query),
          })
        : state.model,
    PressedMore: (state) =>
      state
        .evolve({
          drawn: moreFlags(state.model.drawn, state.props.route.search.query),
        })
        .run(focusNextFlag),
    ResetFilters: (state, { search }) =>
      state.run(arrange(state.props.route, search)).run(focusCount),
  },
  view: (html, { drawn, isSheetOpen, open }) => {
    const { drafts, i18n } = html.reads;

    const { environment, flags, now, people, route } = html.props;

    if (flags === undefined) {
      return html.div();
    }

    if (Arr.isReadonlyArrayEmpty(flags)) {
      return NoFlags(html, {
        create: [html.slots.create],
        i18n,
      });
    }

    const { params, search } = route;
    const personOf = nameOf(people, i18n);

    const list = listFlags({
      flags,
      search,
      environmentId: environment.id,
      language: i18n.language,
      nameOf: personOf,
    });

    const shared = {
      i18n,
      onArrange,
      search,
      facets: facetsOf(html, { i18n, list, personOf }),
      onPick: (filter: FilterName, value: string) =>
        onArrange(toggled(search, filter, value)),
      onReset: onReset({ ...search, ...withoutFilters }),
    };

    return Page(html, {
      bar: [
        EnvironmentLinks(html, {
          current: environment,
          environments: html.props.environments,
          hrefOf: (env) =>
            AppRoute.Flags.href({ params, search: { ...search, env } }),
          i18n,
        }),
        FlagFilterSheet(html, {
          ...shared,
          count: list.count,
          isOpen: isSheetOpen,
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
              create: [html.slots.create],
              isGrouped: list.isGrouped,
              onClear: (filter) =>
                onReset({ ...search, [filter]: withoutFilters[filter] }),
              onSearch,
              onToggle,
              open,
              shown: list.count,
              total: flags.length,
            }),
            list.count > 0 &&
              FlagTable(html, {
                drawn,
                i18n,
                list,
                now,
                personOf,
                environmentName: environment.name,
                hasDraft: (flagId) =>
                  hasDraft(drafts, {
                    flagId,
                    environmentId: environment.id,
                    projectId: environment.projectId,
                  }),
                hrefOf: (flagKey) =>
                  AppRoute.print(flagRoute({ ...params, flagKey, search })),
                onMore: Message.PressedMore(),
                onNearEnd: (isNear) => Message.NearedEnd({ isNear }),
                onSort: (column) =>
                  Message.ArrangedList({
                    search: { ...search, ...sortedBy(search, column) },
                  }),
                query: search.query,
              }),
            list.count > 0 &&
              list.beyond > 0 &&
              BeyondFilters(html, {
                beyond: list.beyond,
                i18n,
                onReset,
                search,
              }),
            list.count === 0 &&
              NoHits(html, {
                beyond: list.beyond,
                environmentName: environment.name,
                i18n,
                onReset,
                search,
              })
          ),
      ],
      isFlush: true,
      search: [FlagSearch(html, { props: { best: list.best, route } })],
      title: i18n.text("flags.title"),
    });
  },
});
