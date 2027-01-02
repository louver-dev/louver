import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { loadStatus } from "#dashboard/components/page-state/load.ts";
import type { LogSearch } from "#dashboard/domain/log-search.ts";
import type { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";

import { itemsOf } from "./loaded-entries.ts";
import type { Entries } from "./loaded-entries.ts";

/** What the log loads. */
export interface LogQueries {
  readonly entries: Entries;
  readonly environments: Query.Result<typeof ListEnvironments>;
}

const pickedIn = (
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

/** What the log asks the server for. It waits for the `environments` if the `search` has one of them. */
export const wantedEntries = (
  {
    project,
    search,
  }: {
    readonly project: typeof ProjectSchema.Type | undefined;
    readonly search: LogSearch;
  },
  environments: Query.Result<typeof ListEnvironments>
) => {
  const environmentIds = pickedIn(search, environments);

  const filters = {
    environmentIds,
    actorIds: search.person,
    from: search.entry,
    subjects: search.about,
  };

  const wanted =
    search.scope === "installation" || project === undefined
      ? filters
      : { ...filters, projectId: project.id };

  return Arr.isReadonlyArrayNonEmpty(search.env) &&
    Arr.isReadonlyArrayEmpty(environmentIds)
    ? undefined
    : wanted;
};

/** Whether there is no entry to show, because none fits or none has loaded yet. */
export const isWithoutEntry = (search: LogSearch, queries: LogQueries) =>
  isWithoutHit(search, queries.environments) ||
  Fn.pipe(queries.entries, itemsOf, Arr.isReadonlyArrayEmpty);

/** The status of the log. While `isBusy`, the entries are still those of the last `search`, so an empty list says nothing about this one. */
export const logStatus = (
  queries: LogQueries,
  options: {
    readonly isBusy: boolean;
    readonly project: typeof ProjectSchema.Type | undefined;
    readonly search: LogSearch;
  }
) => {
  const { entries, environments } = queries;
  const { isBusy, project, search } = options;

  if (isWithoutHit(search, environments)) {
    return "ready";
  }

  if (isBusy && isWithoutEntry(search, queries)) {
    return "loading";
  }

  return project === undefined
    ? loadStatus(entries)
    : loadStatus(environments, entries);
};
