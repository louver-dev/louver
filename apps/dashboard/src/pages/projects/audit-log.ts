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
  MenuChangeSchema,
  closedMenus,
  menuHandlers,
} from "#dashboard/components/filters/filter-menus.ts";
import { FilterSheet } from "#dashboard/components/filters/filter-sheet.ts";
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
  toggleOption,
} from "#dashboard/projects/audit-log/log-filters.ts";
import {
  RefreshPeople,
  logMenus,
} from "#dashboard/projects/audit-log/log-menus.ts";
import { LogToolbar } from "#dashboard/projects/audit-log/log-toolbar.ts";
import { Nameless } from "#dashboard/projects/audit-log/name-removal/removal.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  ArrangedLog: { isReset: Schema.Boolean, search: LogSearchSchema },
  ArrivedNames: {},
  ChangedMenus: { change: MenuChangeSchema },
  WaitedLong: {},
});

const Entries = Html.ref("AuditLogEntries", "section");

const focusEntries = HtmlCommand.Focus.make({ ref: Entries }).pipe(
  Command.asNoop
);

const {
  onClosed,
  onClosedSheet,
  onSearch,
  onToggle,
  onToggleSheet,
  subscriptions,
} = menuHandlers((change) => Message.ChangedMenus({ change }));

/** Who changed what in the project, or in the whole installation. A new installation has no `project` yet. */
export const AuditLogPage = Html.component({
  message: Message,
  model: logMenus.model,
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
    ...logMenus.queries(() => Message.ArrivedNames()),
  },
  reads: { i18n: Texts, nameless: Nameless },
  restore: (model) => ({ ...model, ...closedMenus }),
}).make({
  subscriptions,
  head: ({ reads }) => [Head.title(auditLogTexts(reads.i18n).text("title"))],
  init: () => logMenus.init,
  update: {
    ArrangedLog: (state, { isReset, search }) => {
      const arranged = state.run(arrangeLog(state.props.route, search));

      return isReset ? arranged.run(focusEntries) : arranged;
    },
    ArrivedNames: (state) => state.evolve(logMenus.heard(state)),
    ChangedMenus: (state, { change }) => logMenus.change(state, change),
    WaitedLong: (state) => state.run(RefreshPeople.make()),
  },
  view: (html, model) => {
    const { chosen, isSheetOpen, looks, open } = model;
    const { project, route, user } = html.props;
    const { environments, insiders, names, now } = html.queries;
    const { i18n, nameless } = html.reads;
    const texts = auditLogTexts(i18n);
    const search = logSearchOf(route);

    const { gone, known, people } = logMenus.ofPage({
      model,
      props: html.props,
      queries: html.queries,
    });

    const facets = logFilters({
      i18n,
      search,
      chosen,
      environments,
      insiders,
      known,
      names,
      people,
      nameless: [...nameless, ...gone],
      typed: looks["person"],
    });

    const shared = {
      facets,
      i18n,
      onPick: (filter: LogFilter, value: string) =>
        Message.ArrangedLog({
          isReset: false,
          search: toggleOption(search, filter, value),
        }),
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
          search: { looks, onSearch, onClosed: onClosedSheet },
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
              results: [names, people],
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
                    nameless,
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
