import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import { SwitchLinks } from "@louver/ui/switch-links";
import * as Arr from "effect/Array";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import {
  FilterMenusSchema,
  MenuChangeSchema,
  changedMenus,
  closedMenus,
  menuHandlers,
} from "../../components/filters/filter-menus.ts";
import { FilterSheet } from "../../components/filters/filter-sheet.ts";
import { Page } from "../../components/page.ts";
import { LogSearchSchema, withoutLogFilters } from "../../domain/log-search.ts";
import type { LogFilter } from "../../domain/log-search.ts";
import { CurrentTime } from "../../flags/queries/current-time.ts";
import { EntryList } from "../../projects/audit-log/entry-list.ts";
import {
  allowedSearch,
  isFull,
  logFilters,
} from "../../projects/audit-log/log-filters.ts";
import { LogToolbar } from "../../projects/audit-log/log-toolbar.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { ListPeople } from "../../projects/queries/list-people.ts";
import { AppRoute } from "../../routes.ts";
import { auditLogTexts } from "../../texts/areas/audit-log/audit-log-texts.ts";
import { Texts } from "../../texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  Arranged: { isReset: Schema.Boolean, search: LogSearchSchema },
  ChangedMenus: { change: MenuChangeSchema },
});

const Entries = Html.ref("AuditLogEntries", "section");

const focusEntries = HtmlCommand.Focus.make({ ref: Entries }).pipe(
  Command.asNoop
);

const arrange = (
  route: ReturnType<typeof AppRoute.AuditLog>,
  search: typeof LogSearchSchema.Type
) =>
  Router.patchSearch(AppRoute, route, search, { history: "push" }).pipe(
    Command.asNoop
  );

const { onSearch, onToggle, onToggleSheet } = menuHandlers((change) =>
  Message.ChangedMenus({ change })
);

/** Who changed what in a project, and for owners also in the whole installation. */
export const AuditLogPage = Html.component({
  message: Message,
  model: FilterMenusSchema,
  name: "AuditLogPage",
  props: Schema.Struct({
    project: ProjectSchema,
    route: AppRoute.subset(["AuditLog"]),
    user: UserSchema,
  }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
    now: { args: () => ({}), query: CurrentTime },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(auditLogTexts(reads.i18n).text("title"))],
  init: () => closedMenus,
  update: {
    Arranged: (state, { isReset, search }) => {
      const arranged = state.run(arrange(state.props.route, search));

      return isReset ? arranged.run(focusEntries) : arranged;
    },
    ChangedMenus: (state, { change }) => changedMenus(state.model, change),
  },
  view: (html, { isSheetOpen, open }) => {
    const { project, route, user } = html.props;
    const { environments, now, people } = html.queries;
    const { i18n } = html.reads;
    const { params } = route;
    const texts = auditLogTexts(i18n);
    const search = allowedSearch(route.search, user.owner);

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
        Message.Arranged({ isReset: false, search: pick(filter, value) }),
      onReset: Message.Arranged({
        isReset: true,
        search: { ...search, ...withoutLogFilters },
      }),
    };

    const scopes = Arr.map(["project", "installation"] as const, (scope) => ({
      href: AppRoute.AuditLog.href({
        params,
        search: allowedSearch({ ...search, scope }, user.owner),
      }),
      isCurrent: scope === search.scope,
      label: texts.text(`scope.${scope}`),
    }));

    return Page(html, {
      bar: [
        user.owner &&
          SwitchLinks(html, {
            items: scopes,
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
                Message.Arranged({
                  isReset: true,
                  search: { ...search, [filter]: withoutLogFilters[filter] },
                }),
              onSearch,
              onToggle,
              open,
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
                  onEmit: { Reset: () => shared.onReset },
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
