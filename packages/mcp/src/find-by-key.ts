import type { Management } from "@louver/effect/management";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import {
  Refused,
  refuse,
  unknownEnvironment,
  unknownFlag,
  unknownProject,
} from "./refused.ts";

const findKey = <Item extends { readonly key: string }>(
  items: readonly Item[],
  key: string,
  message: string
) =>
  Arr.findFirst(items, (item) => item.key === key).pipe(
    Effect.fromOption,
    Effect.mapError(() => new Refused({ message }))
  );

/**
 * Finds the projects, environments and flags that belong to the keys of an assistant.
 *
 * @returns One function for each kind.
 */
export const findByKeyIn = ({
  environments,
  flags,
  projects,
}: Management["Service"]) => {
  const findProject = Effect.fnUntraced(function* (project: string) {
    const all = yield* projects.list;

    return yield* findKey(all, project, unknownProject(project));
  });

  const findFlag = Effect.fnUntraced(function* (keys: {
    readonly flag: string;
    readonly project: string;
  }) {
    const { id: projectId } = yield* findProject(keys.project);

    const all = yield* flags
      .list(projectId)
      .pipe(Effect.mapError(refuse(keys.project)));

    return yield* findKey(all, keys.flag, unknownFlag(keys.project));
  });

  const findConfig = Effect.fnUntraced(function* (keys: {
    readonly environment: string;
    readonly flag: string;
    readonly project: string;
  }) {
    const { id: flagId, projectId } = yield* findFlag(keys);

    const all = yield* environments
      .list(projectId)
      .pipe(Effect.mapError(refuse(keys.project)));

    const { id: environmentId } = yield* findKey(
      all,
      keys.environment,
      unknownEnvironment(keys.project)
    );

    return { environmentId, flagId, projectId };
  });

  return { findConfig, findFlag, findProject };
};
