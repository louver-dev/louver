import { AuditSubjectSchema } from "@louver/contracts/audit/event";
import { maxFilterValues } from "@louver/contracts/audit/filter";
import { nameOrder } from "@louver/contracts/list/name-order";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import type * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";

import type { Facet } from "#dashboard/components/filters/filter-bar.ts";
import type { FilterMenusSchema } from "#dashboard/components/filters/filter-menus.ts";
import { loadStatus } from "#dashboard/components/page-state/load.ts";
import {
  LogFilterSchema,
  withoutLogFilters,
} from "#dashboard/domain/log-search.ts";
import type { LogFilter, LogSearch } from "#dashboard/domain/log-search.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import type { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The pages that show the audit log. */
export const LogRoute = AppRoute.subset(["AuditLog", "InstallationLog"]);

const outsideProjects = ["user", "signIn", "accessToken", "assistant"] as const;

interface Named<A> {
  readonly label: string;
  readonly value: A;
}

const withPicked = <A extends string>(
  known: readonly Named<A>[],
  picked: readonly A[],
  labelOf: (value: A) => string
) => [
  ...known,
  ...Arr.flatMap(picked, (value) =>
    Arr.some(known, (one) => one.value === value)
      ? []
      : [{ label: labelOf(value), value }]
  ),
];

const toggledIn = <A extends string>(
  picked: readonly A[],
  options: readonly Named<A>[],
  value: string
) => {
  const others = Arr.filter(picked, (other) => other !== value);

  if (others.length < picked.length) {
    return others;
  }

  const added = Arr.flatMap(options, (option) =>
    option.value === value ? [option.value] : []
  );

  return Arr.take([...picked, ...added], maxFilterValues);
};

/** Whether a filter has as many values as the server takes. */
export const isFull = (search: LogSearch) =>
  Arr.some(
    LogFilterSchema.literals,
    (filter) => search[filter].length >= maxFilterValues
  );

/**
 * What the page at `route` shows. A filter keeps as many values as the server takes. The log of the
 * installation has no filter for environments, because each one belongs to a project. A link to one
 * entry shows the log without filters, so none of them can hide the entry.
 */
export const logSearchOf = (route: typeof LogRoute.Type) => {
  const { about, entry, person } = route.search;
  const isProject = AppRoute.guards.AuditLog(route);
  const scope = isProject ? "project" : "installation";

  if (entry !== undefined) {
    const linked: LogSearch = { ...withoutLogFilters, entry, scope };

    return linked;
  }

  const search: LogSearch = {
    about: Arr.take(about, maxFilterValues),
    env: isProject ? Arr.take(route.search.env, maxFilterValues) : [],
    person: Arr.take(person, maxFilterValues),
    scope,
  };

  return search;
};

/** Writes the filters into the address of the page at `route`. A log that began at one entry begins at the newest one again. */
export const arrangeLog = (route: typeof LogRoute.Type, search: LogSearch) => {
  const { about, entry, env, person }: LogSearch = Struct.omit(search, [
    "entry",
  ]);

  return (
    AppRoute.guards.AuditLog(route)
      ? Router.patchSearch(
          AppRoute,
          route,
          { about, entry, env, person },
          { history: "push" }
        )
      : Router.patchSearch(
          AppRoute,
          route,
          { about, entry, person },
          { history: "push" }
        )
  ).pipe(Command.asNoop);
};

/** Whether the page needs the names of all people: the person looks for somebody in the filter, or has picked somebody. */
export const needsPeople = (
  {
    isSheetOpen,
    looks: { person: typed },
  }: Omit<typeof FilterMenusSchema.Type, "open">,
  search: LogSearch
) =>
  isSheetOpen ||
  typed !== undefined ||
  Arr.isReadonlyArrayNonEmpty(search.person);

/** The filters of the log with the options that have loaded. `pick` gives the search after a press on an option. A picked value that nobody knows stays in the list, so the person can take it back. */
export const logFilters = (options: {
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly i18n: Translator;
  readonly people: Query.Result<typeof ListPeople>;
  readonly search: LogSearch;
}) => {
  const { environments, i18n, people, search } = options;
  const texts = auditLogTexts(i18n);
  const isWhole = search.scope === "installation";

  const subjects = Arr.flatMap(AuditSubjectSchema.literals, (value) =>
    isWhole || !Arr.contains(outsideProjects, value)
      ? [{ label: texts.text(`subject.${value}`), value }]
      : []
  );

  const persons = AsyncResult.value(people).pipe(
    Option.getOrElse(() => []),
    Arr.map(({ id, name }) => ({ label: name, value: String(id) })),
    Arr.sortBy(
      Order.mapInput(
        nameOrder(i18n.language),
        ({ label }: Named<string>) => label
      )
    )
  );

  const named = {
    about: withPicked(subjects, search.about, (value) =>
      texts.text(`subject.${value}`)
    ),
    env: withPicked(
      AsyncResult.value(environments).pipe(
        Option.getOrElse(() => []),
        Arr.map(({ key, name }) => ({ label: name, value: key }))
      ),
      search.env,
      (key) => key
    ),
    person: withPicked(persons, search.person, () =>
      AsyncResult.isSuccess(people)
        ? texts.text("removedPerson")
        : i18n.text("unavailable.loading")
    ),
  };

  const noPerson = () => {
    const status = loadStatus(people);

    return i18n.text(
      status === "ready" ? "flags.filter.none" : `unavailable.${status}`
    );
  };

  const facetOf = (filter: LogFilter) => {
    const items = Arr.map(named[filter], ({ label, value }) => ({
      isPicked: Arr.contains(search[filter], value),
      label,
      value,
    }));

    const facet: Facet<LogFilter> = {
      filter,
      items,
      more: filter === "person" ? { none: noPerson() } : undefined,
      name: texts.text(`filter.${filter}`),
      picked: Arr.flatMap(items, ({ isPicked, label }) =>
        isPicked ? [label] : []
      ),
    };

    return facet;
  };

  const pick = (filter: LogFilter, value: string) => {
    const picks = {
      about: () => ({
        ...search,
        about: toggledIn(search.about, named.about, value),
      }),
      env: () => ({ ...search, env: toggledIn(search.env, named.env, value) }),
      person: () => ({
        ...search,
        person: toggledIn(search.person, named.person, value),
      }),
    } satisfies Record<LogFilter, () => LogSearch>;

    return picks[filter]();
  };

  return {
    facets: isWhole
      ? [facetOf("person"), facetOf("about")]
      : Arr.map(LogFilterSchema.literals, (filter) => facetOf(filter)),
    pick,
  };
};
