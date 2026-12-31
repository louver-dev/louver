import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import { SwitchLinks } from "@louver/ui/switch-links";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { CurrentTime } from "#dashboard/api/current-time.ts";
import {
  FilterMenusSchema,
  MenuChangeSchema,
  changedMenus,
  closedMenus,
  menuHandlers,
} from "#dashboard/components/filters/filter-menus.ts";
import { FilterSheet } from "#dashboard/components/filters/filter-sheet.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { Page } from "#dashboard/components/page.ts";
import {
  LogSearchSchema,
  withoutLogFilters,
} from "#dashboard/domain/log-search.ts";
import type { LogFilter } from "#dashboard/domain/log-search.ts";
import { EntryList } from "#dashboard/projects/audit-log/entry-list.ts";
import {
  LogRoute,
  arrangeLog,
  isFull,
  logFilters,
  logSearchOf,
  needsPeople,
} from "#dashboard/projects/audit-log/log-filters.ts";
import { LogToolbar } from "#dashboard/projects/audit-log/log-toolbar.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  ArrangedLog: { isReset: Schema.Boolean, search: LogSearchSchema },
  ChangedMenus: { change: MenuChangeSchema },
  WaitedLong: {},
});

const Entries = Html.ref("AuditLogEntries", "section");

const focusEntries = HtmlCommand.Focus.make({ ref: Entries }).pipe(
  Command.asNoop
);

const RefreshPeople = loadAgain("audit-log/RefreshPeople", ListPeople);

const { onClosed, onSearch, onToggle, onToggleSheet } = menuHandlers((change) =>
  Message.ChangedMenus({ change })
);

/** Who changed what in the project, or in the whole installation. A new installation has no `project` yet. */
export const AuditLogPage = Html.component({
  message: Message,
  model: FilterMenusSchema,
  name: "AuditLogPage",
  props: Schema.Struct({
    project: Schema.UndefinedOr(ProjectSchema),
    route: LogRoute,
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ({ props: { project } }) => project && { projectId: project.id },
      query: ListEnvironments,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: {
      args: ({ model, props: { route } }) =>
        needsPeople(model, logSearchOf(route)) ? {} : undefined,
      query: ListPeople,
    },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(auditLogTexts(reads.i18n).text("title"))],
  init: () => closedMenus,
  update: {
    ArrangedLog: (state, { isReset, search }) => {
      const arranged = state.run(arrangeLog(state.props.route, search));

      return isReset ? arranged.run(focusEntries) : arranged;
    },
    ChangedMenus: (state, { change }) => changedMenus(state.model, change),
    WaitedLong: (state) => state.run(RefreshPeople.make()),
  },
  view: (html, { isSheetOpen, looks, open }) => {
    const { project, route, user } = html.props;
    const { environments, now, people } = html.queries;
    const { i18n } = html.reads;
    const texts = auditLogTexts(i18n);
    const search = logSearchOf(route);

    const { facets, pick } = logFilters({
      i18n,
      search,
      environments,
      people,
    });

    const shared = {
      facets,
      i18n,
      onPick: (filter: LogFilter, value: string) =>
        Message.ArrangedLog({ isReset: false, search: pick(filter, value) }),
      onReset: Message.ArrangedLog({
        isReset: true,
        search: { ...search, ...withoutLogFilters },
      }),
    };

    const { about, env, person } = search;

    const scopesOf = ({ key: projectKey }: typeof ProjectSchema.Type) => [
      {
        href: AppRoute.AuditLog.href({
          params: { projectKey },
          search: { about, env, person },
        }),
        isCurrent: search.scope === "project",
        label: texts.text("scope.project"),
      },
      {
        href: AppRoute.InstallationLog.href({ search: { about, person } }),
        isCurrent: search.scope === "installation",
        label: texts.text("scope.installation"),
      },
    ];

    return Page(html, {
      bar: [
        user.owner &&
          project !== undefined &&
          SwitchLinks(html, {
            items: scopesOf(project),
            label: texts.text("scope.label"),
          }),
        FilterSheet(html, {
          ...shared,
          done: texts.text("filter.show"),
          isOpen: isSheetOpen,
          onToggle: onToggleSheet,
          title: texts.text("filter.title"),
        }),
      ],
      children: [
        html.div
          .class(
            "@container/list isolate mx-auto max-w-360 [--bar:2.75rem] pointer-coarse:[--bar:3.375rem]"
          )
          .children(
            html.p
              .class(
                "max-w-[80ch] px-6 pb-2 text-pretty text-soft max-tablet:p-4"
              )
              .children(texts.text("lead")),
            LogToolbar(html, {
              ...shared,
              isFull: isFull(search),
              onClear: (filter) =>
                Message.ArrangedLog({
                  isReset: true,
                  search: { ...search, [filter]: withoutLogFilters[filter] },
                }),
              looks,
              onClosed,
              onSearch,
              onToggle,
              open,
            }),
            RetriedSearch(html, {
              onRetry: Message.WaitedLong(),
              results: [people],
            }),
            html.section
              .ref(Entries)
              .attrs({
                "aria-label": texts.text("entries"),
                tabindex: "-1",
              })
              .class("outline-none")
              .children(
                EntryList(html, {
                  key: `${search.scope} ${project?.id ?? ""}`,
                  onEmit: { RequestedReset: () => shared.onReset },
                  props: {
                    project,
                    search,
                    isOwner: user.owner,
                    now: AsyncResult.value(now),
                  },
                })
              )
          ),
      ],
      isFlush: true,
      title: texts.text("title"),
    });
  },
});
