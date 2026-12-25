import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Page } from "../../components/page.ts";
import { FilterNameSchema } from "../../domain/filters.ts";
import { listFlags } from "../../domain/flag-list.ts";
import { ListSearchSchema, sortedBy } from "../../domain/list-search.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import { EnvironmentLinks } from "../../projects/environment-links.ts";
import { nameOf } from "../../projects/name-of.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { Drafts, hasDraft } from "../drafts/drafts.ts";
import { facetsOf } from "./facets.ts";
import { FilterSheet } from "./filter-sheet.ts";
import { FlagSearch } from "./flag-search.ts";
import { FlagTable } from "./flag-table.ts";
import { BeyondFilters, NoFlags, NoHits } from "./no-hits.ts";
import { Toolbar, focusCount } from "./toolbar.ts";

const Message = UiSchema.TaggedEnum({
  Arranged: { search: ListSearchSchema },
  Reset: { search: ListSearchSchema },
  SearchedFilter: { query: Schema.String },
  ToggledFilter: { filter: FilterNameSchema, isOpen: Schema.Boolean },
  ToggledSheet: { isOpen: Schema.Boolean },
});

const arrange = (
  route: ReturnType<typeof AppRoute.Flags>,
  search: ListSearch
) =>
  Router.patchSearch(AppRoute, route, search, { history: "push" }).pipe(
    Command.asNoop
  );

/**
 * The flags of a project in one environment, with the search, the filters and the order that the
 * address says. The button for a new flag goes into the slot `create`.
 */
export const FlagList = Html.component({
  message: Message,
  model: Schema.Struct({
    isSheetOpen: Schema.Boolean,
    open: Schema.Option(
      Schema.Struct({ filter: FilterNameSchema, query: Schema.String })
    ),
  }),
  name: "FlagList",
  props: Schema.Struct({
    environment: EnvironmentSchema,
    environments: Schema.Array(EnvironmentSchema),
    flags: Schema.Array(FlagOverviewSchema),
    now: Schema.Date,
    people: Schema.Array(UserSchema),
    route: AppRoute.subset(["Flags"]),
  }),
  reads: { drafts: Drafts, i18n: Texts },
  slots: ["create"],
}).make({
  init: () => ({ isSheetOpen: false, open: Option.none() }),
  update: {
    Arranged: (state, { search }) =>
      state.run(arrange(state.props.route, search)),
    Reset: (state, { search }) =>
      state.run(arrange(state.props.route, search)).run(focusCount),
    SearchedFilter: (state, { query }) =>
      state.evolve({ open: Option.map((open) => ({ ...open, query })) }),
    ToggledFilter: (state, { filter, isOpen }) =>
      state.evolve({
        open: (open) =>
          isOpen
            ? Option.some({ filter, query: "" })
            : Option.filter(open, (other) => other.filter !== filter),
      }),
    ToggledSheet: (state, { isOpen }) => state.evolve({ isSheetOpen: isOpen }),
  },
  view: (html, { isSheetOpen, open }) => {
    const { drafts, i18n } = html.reads;

    const { environment, flags, now, people, route } = html.props;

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
      search,
      facets: facetsOf(html, { i18n, list, personOf }),
      onArrange: (next: ListSearch) => Message.Arranged({ search: next }),
      onReset: (next: ListSearch) => Message.Reset({ search: next }),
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
        FilterSheet(html, {
          ...shared,
          count: list.count,
          isOpen: isSheetOpen,
          onToggle: (isOpen) => Message.ToggledSheet({ isOpen }),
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
              onSearch: (query) => Message.SearchedFilter({ query }),
              onToggle: (filter, isOpen) =>
                Message.ToggledFilter({ filter, isOpen }),
              open,
              shown: list.count,
              total: flags.length,
            }),
            list.count > 0 &&
              FlagTable(html, {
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
                onSort: (column) =>
                  Message.Arranged({
                    search: { ...search, ...sortedBy(search, column) },
                  }),
                query: search.query,
              }),
            list.count > 0 &&
              list.beyond > 0 &&
              BeyondFilters(html, { ...shared, beyond: list.beyond }),
            list.count === 0 &&
              NoHits(html, {
                ...shared,
                beyond: list.beyond,
                environmentName: environment.name,
              })
          ),
      ],
      isFlush: true,
      search: [FlagSearch(html, { props: { best: list.best, route } })],
      title: i18n.text("flags.title"),
    });
  },
});
