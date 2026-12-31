import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { loadStatus } from "#dashboard/components/page-state/load.ts";
import type { LogSearch } from "#dashboard/domain/log-search.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import type { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import type { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";

import { directoryOf } from "./directory.ts";
import { itemsOf } from "./loaded-entries.ts";
import type { Entries } from "./loaded-entries.ts";

/** What the log loads. */
export interface LogQueries {
  readonly entries: Entries;
  readonly environments: Query.Result<typeof ListEnvironments>;
  readonly people: Query.Result<typeof ListPeople>;
  readonly projects: Query.Result<typeof ListProjects>;
}

/** The ids of the picked environments. There are none until the environments have loaded. */
export const pickedIn = (
  search: LogSearch,
  environments: Query.Result<typeof ListEnvironments>
) =>
  AsyncResult.value(environments).pipe(
    Option.getOrElse(() => []),
    Arr.flatMap(({ id, key }) => (Arr.contains(search.env, key) ? [id] : []))
  );

const isWithoutHit = (
  search: LogSearch,
  environments: Query.Result<typeof ListEnvironments>
) =>
  Arr.isReadonlyArrayNonEmpty(search.env) &&
  AsyncResult.isSuccess(environments) &&
  Arr.isReadonlyArrayEmpty(pickedIn(search, environments));

/** Whether there is no entry to show, because none fits or none has loaded yet. */
export const isWithoutEntry = (
  search: LogSearch,
  queries: Pick<LogQueries, "entries" | "environments">
) =>
  isWithoutHit(search, queries.environments) ||
  Fn.pipe(queries.entries, itemsOf, Arr.isReadonlyArrayEmpty);

/** The status of the log. While `isBusy`, the entries are still those of the last `search`, so an empty list says nothing about this one. */
export const logStatus = (
  queries: Pick<LogQueries, "entries" | "environments" | "people">,
  options: {
    readonly isBusy: boolean;
    readonly project: typeof ProjectSchema.Type | undefined;
    readonly search: LogSearch;
  }
) => {
  const { entries, environments, people } = queries;
  const { isBusy, project, search } = options;

  if (isWithoutHit(search, environments)) {
    return "ready";
  }

  if (isBusy && isWithoutEntry(search, queries)) {
    return "loading";
  }

  return project === undefined
    ? loadStatus(people, entries)
    : loadStatus(environments, people, entries);
};

/** Finds what the entries are about, with the people and projects that have loaded so far. */
export const knownIn = (
  queries: Pick<LogQueries, "entries" | "people" | "projects">
) =>
  directoryOf({
    entries: itemsOf(queries.entries),
    people: queries.people,
    projects: AsyncResult.value(queries.projects).pipe(
      Option.getOrElse(() => [])
    ),
  });

/** Whether an entry is about a person or a project that is not in the lists, although they have loaded. */
export const isIncomplete = (queries: Parameters<typeof knownIn>[0]) => {
  const directory = knownIn(queries);

  return Fn.pipe(
    itemsOf(queries.entries),
    Arr.some((entry) =>
      Arr.some(
        ["actor", "project", "user"] as const,
        (kind) => directory(entry)[kind].state === "gone"
      )
    )
  );
};
