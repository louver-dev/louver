import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { WatchFlags } from "../flags/queries/watch-flags.ts";
import { ListEnvironments } from "../projects/queries/list-environments.ts";
import type { ListProjects } from "../projects/queries/list-projects.ts";
import { AppRoute } from "../routes.ts";
import type { WorkspaceRoute } from "../routes.ts";

const showsFlags = AppRoute.isAnyOf(["Flag", "Flags"]);

const projectOfFlags = ({
  props: { route },
  queries: { projects },
}: {
  readonly props: { readonly route: typeof WorkspaceRoute.Type };
  readonly queries: { readonly projects: Query.Result<typeof ListProjects> };
}) =>
  AsyncResult.value(projects).pipe(
    Option.filter(() => showsFlags(route)),
    Option.flatMap((known) =>
      Arr.findFirst(
        known,
        ({ key }) =>
          "projectKey" in route.params && key === route.params.projectKey
      )
    ),
    Option.map(({ id }) => ({ projectId: id })),
    Option.getOrUndefined
  );

/** The queries of a page with flags. A component with the query `projects` can wait for their first answer. */
export const flagsOfRoute = {
  environments: { args: projectOfFlags, query: ListEnvironments },
  flags: { args: projectOfFlags, query: WatchFlags },
} as const;

/** Whether one of these queries waits for its first answer. */
export const isFirstLoad = (
  ...results: readonly AsyncResult.AsyncResult<unknown, unknown>[]
) =>
  Arr.some(
    results,
    (result) => AsyncResult.isInitial(result) && result.waiting
  );
