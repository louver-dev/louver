import { AuditSubjectSchema } from "@louver/contracts/audit/event";
import { maxFilterValues } from "@louver/contracts/audit/filter";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import type * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";

import type { Facet } from "#dashboard/components/filters/filter-bar.ts";
import {
  LogFilterSchema,
  withoutLogFilters,
} from "#dashboard/domain/log-search.ts";
import type { LogFilter, LogSearch } from "#dashboard/domain/log-search.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";

import { personOptions } from "./person-options.ts";
import type { PersonOptions } from "./person-options.ts";

/** The pages that show the audit log. */
export const LogRoute = AppRoute.subset(["AuditLog", "InstallationLog"]);

const outsideProjects = [
  "user",
  "signIn",
  "accessToken",
  "assistant",
  "mail",
  "auditLog",
] as const;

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
  value: string,
  isValue: (text: string) => text is A
) => {
  const others = Arr.filter(picked, (other) => other !== value);

  if (others.length < picked.length || !isValue(value)) {
    return others;
  }

  return Arr.take([...picked, value], maxFilterValues);
};

/** The search after a press on an option of a filter. */
export const toggleOption = (
  search: LogSearch,
  filter: LogFilter,
  value: string
) => {
  const toggled = {
    about: () => ({
      ...search,
      about: toggledIn(search.about, value, Schema.is(AuditSubjectSchema)),
    }),
    env: () => ({
      ...search,
      env: toggledIn(search.env, value, Schema.is(EntityKeySchema)),
    }),
    person: () => ({
      ...search,
      person: toggledIn(search.person, value, Schema.is(Schema.String)),
    }),
  } satisfies Record<LogFilter, () => LogSearch>;

  return toggled[filter]();
};

const shownValues = <A>(values: readonly A[]) =>
  Arr.take(Arr.dedupe(values), maxFilterValues);

/** Whether a filter has as many values as the server takes. */
export const isFull = (search: LogSearch) =>
  Arr.some(
    LogFilterSchema.literals,
    (filter) => search[filter].length >= maxFilterValues
  );

/**
 * What the page at `route` shows. A filter keeps each value once, and as many as the server takes. The log of the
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
    about: shownValues(about),
    env: isProject ? shownValues(route.search.env) : [],
    person: shownValues(person),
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

/** The filters of the log with the options that have loaded. A picked value that nobody knows stays in the list, so the person can take it back. */
export const logFilters = (
  options: PersonOptions & {
    readonly environments: Query.Result<typeof ListEnvironments>;
    readonly search: LogSearch;
  }
) => {
  const { environments, i18n, search } = options;
  const texts = auditLogTexts(i18n);
  const isWhole = search.scope === "installation";

  const subjects = Arr.flatMap(AuditSubjectSchema.literals, (value) =>
    isWhole || !Arr.contains(outsideProjects, value)
      ? [{ label: texts.text(`subject.${value}`), value }]
      : []
  );

  const persons = personOptions(options);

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
    person: persons.named,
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
      more: filter === "person" ? persons.more : undefined,
      name: texts.text(`filter.${filter}`),
      picked: Arr.flatMap(items, ({ isPicked, label }) =>
        isPicked ? [label] : []
      ),
    };

    return facet;
  };

  return isWhole
    ? [facetOf("person"), facetOf("about")]
    : Arr.map(LogFilterSchema.literals, (filter) => facetOf(filter));
};
