import type { EntityKey } from "@louver/contracts/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Component from "effect/ui/Component";
import type * as Query from "effect/ui/Query";

import type { FindProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import type { GetProject } from "#dashboard/projects/queries/projects/get-project.ts";

/** What the tab asks the server about projects, for every page. */
export interface ProjectResults {
  /** The first projects that the person can see. */
  readonly projects: Query.Result<typeof FindProjects>;
  /** The answer about the project of the page, if it is not among the first ones. */
  readonly single: Component.KeyedResults<typeof GetProject>;
}

/** The first projects, or none until they are there. */
export const rowsIn = ({ projects }: Pick<ProjectResults, "projects">) =>
  projects.pipe(
    AsyncResult.value,
    Option.match({ onNone: () => [], onSome: ({ rows }) => rows })
  );

/** The project with this key, if it is among the first ones. */
export const withKey = (
  queries: Pick<ProjectResults, "projects">,
  wanted: EntityKey
) => Arr.findFirst(rowsIn(queries), ({ key }) => key === wanted);

/** The answer for this key. */
export const singleWith = ({ single }: ProjectResults, key: EntityKey) =>
  Option.match(single.get({ key }), {
    onNone: () => AsyncResult.initial(false),
    onSome: ({ result }) => result,
  });

/** Whether this is the answer to the newest question. */
export const isFresh = <A, E>(
  result: AsyncResult.AsyncResult<A, E>
): result is AsyncResult.Success<A, E> =>
  AsyncResult.isSuccess(result) && !result.waiting;

/** Whether the answer got lost, and nobody has asked again. */
export const isLost = <A, E>(result: AsyncResult.AsyncResult<A, E>) =>
  AsyncResult.isFailure(result) && !result.waiting;
