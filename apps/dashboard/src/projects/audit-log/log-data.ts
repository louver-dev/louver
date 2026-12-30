import type { ProjectId } from "@louver/contracts/id";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Record from "effect/Record";
import type * as Component from "effect/ui/Component";
import type * as Query from "effect/ui/Query";

import type { LogSearch } from "#dashboard/domain/log-search.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/list-environments.ts";
import type { ListPeople } from "#dashboard/projects/queries/list-people.ts";
import type { ListProjects } from "#dashboard/projects/queries/list-projects.ts";

import { directoryOf } from "./directory.ts";
import type { ListNames } from "./list-names.ts";
import { itemsOf } from "./loaded-entries.ts";
import type { Entries } from "./loaded-entries.ts";

/** The projects whose names the entries need. A deleted project has none. */
export const projectsIn = (
  project: typeof ProjectSchema.Type | undefined,
  queries: {
    readonly entries: Entries;
    readonly projects: Query.Result<typeof ListProjects>;
  }
) => {
  const named = queries.entries.pipe(
    itemsOf,
    Arr.flatMap(({ event }) => ("projectId" in event ? [event.projectId] : []))
  );

  return AsyncResult.value(queries.projects).pipe(
    Option.getOrElse(() => []),
    Arr.flatMap(({ id }) => (Arr.contains(named, id) ? [id] : [])),
    Arr.union(project === undefined ? [] : [project.id]),
    Arr.map((projectId) => ({ projectId }))
  );
};

/** The names in one project, as far as they have loaded. */
export const namesIn = (
  names: Component.KeyedResults<typeof ListNames>,
  projectId: ProjectId
) =>
  names.get({ projectId }).pipe(
    Option.map(({ result }) => result),
    Option.getOrElse(() => AsyncResult.initial(true))
  );

/** The ids of the picked environments. There are none until the environments have loaded. */
export const pickedIn = (
  search: LogSearch,
  environments: Query.Result<typeof ListEnvironments>
) =>
  AsyncResult.value(environments).pipe(
    Option.getOrElse(() => []),
    Arr.flatMap(({ id, key }) => (Arr.contains(search.env, key) ? [id] : []))
  );

/** Whether the project has none of the picked environments, so no entry can fit. */
export const isWithoutHit = (
  search: LogSearch,
  environments: Query.Result<typeof ListEnvironments>
) =>
  Arr.isReadonlyArrayNonEmpty(search.env) &&
  AsyncResult.isSuccess(environments) &&
  Arr.isReadonlyArrayEmpty(pickedIn(search, environments));

/** Finds what the entries are about, with the names that have loaded so far. */
export const knownIn = (queries: {
  readonly entries: Entries;
  readonly names: Component.KeyedResults<typeof ListNames>;
  readonly people: Query.Result<typeof ListPeople>;
  readonly projects: Query.Result<typeof ListProjects>;
}) =>
  directoryOf({
    entries: itemsOf(queries.entries),
    namesOf: (projectId) => namesIn(queries.names, projectId),
    people: queries.people,
    projects: AsyncResult.value(queries.projects).pipe(
      Option.getOrElse(() => [])
    ),
  });

/** Whether an entry is about something that is not in the lists, although they have loaded. */
export const isIncomplete = (queries: Parameters<typeof knownIn>[0]) => {
  const directory = knownIn(queries);

  return Fn.pipe(
    itemsOf(queries.entries),
    Arr.some((entry) =>
      Record.some(directory(entry), ({ state }) => state === "gone")
    )
  );
};
