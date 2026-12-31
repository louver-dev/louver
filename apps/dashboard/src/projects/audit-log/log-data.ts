import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import type { LogSearch } from "#dashboard/domain/log-search.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import type { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import type { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";

import { directoryOf } from "./directory.ts";
import { itemsOf } from "./loaded-entries.ts";
import type { Entries } from "./loaded-entries.ts";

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

/** Finds what the entries are about, with the people and projects that have loaded so far. */
export const knownIn = (queries: {
  readonly entries: Entries;
  readonly people: Query.Result<typeof ListPeople>;
  readonly projects: Query.Result<typeof ListProjects>;
}) =>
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
