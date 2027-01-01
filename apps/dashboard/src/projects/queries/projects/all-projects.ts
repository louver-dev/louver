import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";

import {
  FindProjects,
  firstProjects,
  hasAllProjects,
} from "./find-projects.ts";

const lacksSome = Predicate.not(hasAllProjects);

/** What a form knows from an answer with all projects that the person can see. Without `isCurrent`, the `rows` can be too old to save anything with them: say then that they load or `hasFailed`. */
export const knownFrom = (result: Query.Result<typeof ListProjects>) => {
  const rows = AsyncResult.value(result);
  const hasFailed = AsyncResult.isFailure(result);

  return {
    hasFailed,
    rows,
    isCurrent: Option.isSome(rows) && !hasFailed,
    isWaiting: result.waiting,
  };
};

/** All projects in one answer, for the `queries` of a page that does not know the first ones. */
export const everyProject = { args: () => ({}), query: ListProjects };

/** The command for `Try again` after `allProjects` did not load. */
export const LoadAllProjects = loadAgain(
  "projects/LoadAllProjects",
  FindProjects,
  ListProjects
);

/**
 * All projects that the person can see, for a form that needs them together. They are often the ones
 * that every page knows already. Then `queries` asks for nothing more. `read` gives no `rows` until all
 * are there, which is not the same as a person without projects. They are not `isCurrent` after a newer
 * answer did not arrive, or while the number of projects is another one.
 */
export const allProjects = {
  queries: {
    firstPart: { args: () => firstProjects, query: FindProjects },
    wholeList: {
      args: ({
        queries: { firstPart },
      }: {
        readonly queries: {
          readonly firstPart: Query.Result<typeof FindProjects>;
        };
      }) =>
        firstPart.pipe(AsyncResult.value, Option.exists(lacksSome))
          ? {}
          : undefined,
      query: ListProjects,
    },
  },
  read: ({
    firstPart,
    wholeList,
  }: {
    readonly firstPart: Query.Result<typeof FindProjects>;
    readonly wholeList: Query.Result<typeof ListProjects>;
  }) => {
    const first = AsyncResult.value(firstPart);

    if (!Option.exists(first, lacksSome)) {
      return firstPart.pipe(
        AsyncResult.map(({ rows }) => rows),
        knownFrom
      );
    }

    const known = knownFrom(wholeList);

    const isOutdated = Option.all([first, known.rows]).pipe(
      Option.exists(([{ total }, rows]) => rows.length !== total)
    );

    const isWaiting = known.isWaiting || firstPart.waiting;

    return isOutdated
      ? { ...known, hasFailed: known.hasFailed || !isWaiting, isCurrent: false }
      : known;
  },
};
