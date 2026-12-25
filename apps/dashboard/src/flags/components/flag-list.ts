import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Page } from "../../components/page.ts";
import { FilterNameSchema } from "../../domain/filters.ts";
import { listFlags } from "../../domain/flag-list.ts";
import { ListSearchSchema, sortedBy } from "../../domain/list-search.ts";
import type { ListSearch } from "../../domain/list-search.ts";
import { Texts } from "../../i18n.ts";
import { EnvironmentLinks } from "../../projects/environment-links.ts";
import { nameOf } from "../../projects/name-of.ts";
import { AppRoute } from "../../routes.ts";
import { facetsOf } from "./facets.ts";
import { FilterSheet } from "./filter-sheet.ts";
import { FlagSearch } from "./flag-search.ts";
import { FlagTable } from "./flag-table.ts";
import { BeyondFilters, NoHits } from "./no-hits.ts";
import { Toolbar } from "./toolbar.ts";

const Message = UiSchema.TaggedEnum({
  Arranged: { search: ListSearchSchema },
  Reset: { search: ListSearchSchema },
  SearchedFilter: { query: Schema.String },
  ToggledFilter: { filter: FilterNameSchema, isOpen: Schema.Boolean },
  ToggledSheet: { isOpen: Schema.Boolean },
});

const Count = Html.ref("FlagCount", "p");

const arrange = (
  route: ReturnType<typeof AppRoute.Flags>,
  search: ListSearch
) =>
  Router.patchSearch(AppRoute, route, search, { history: "push" }).pipe(
    Command.asNoop
  );

/**
 * The flags of a project in one environment, with the search, the filters and the order that the
 * address says.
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
    project: ProjectSchema,
    route: AppRoute.subset(["Flags"]),
    user: UserSchema,
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({ isSheetOpen: false, open: Option.none() }),
  update: {
    Arranged: (state, { search }) =>
      state.run(arrange(state.props.route, search)),
    Reset: (state, { search }) =>
      state
        .run(arrange(state.props.route, search))
        .run(HtmlCommand.Focus.make({ ref: Count }).pipe(Command.asNoop)),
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
    const { i18n } = html.reads;

    const { environment, flags, now, people, project, route, user } =
      html.props;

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
              count: Count,
              isGrouped: list.isGrouped,
              onSearch: (query) => Message.SearchedFilter({ query }),
              onToggle: (filter, isOpen) =>
                Message.ToggledFilter({ filter, isOpen }),
              open,
              project,
              shown: list.count,
              total: flags.length,
              user,
            }),
            list.count > 0 &&
              FlagTable(html, {
                i18n,
                list,
                now,
                personOf,
                environmentName: environment.name,
                onSort: (column) =>
                  Message.Arranged({
                    search: { ...search, ...sortedBy(search, column) },
                  }),
                projectKey: project.key,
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
