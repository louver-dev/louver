import * as Effect from "effect/Effect";
import type { Management } from "louver/management";

import {
  Refused,
  refuse,
  unknownEnvironment,
  unknownFlag,
  unknownProject,
} from "./refused.ts";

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

    return (
      all.find(({ key }) => key === project) ??
      (yield* new Refused({ message: unknownProject(project) }))
    );
  });

  const findFlag = Effect.fnUntraced(function* (keys: {
    readonly flag: string;
    readonly project: string;
  }) {
    const { id: projectId } = yield* findProject(keys.project);

    const all = yield* flags
      .list(projectId)
      .pipe(Effect.mapError(refuse(keys.project)));

    return (
      all.find(({ key }) => key === keys.flag) ??
      (yield* new Refused({ message: unknownFlag(keys.project) }))
    );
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

    const { id: environmentId } =
      all.find(({ key }) => key === keys.environment) ??
      (yield* new Refused({ message: unknownEnvironment(keys.project) }));

    return { environmentId, flagId, projectId };
  });

  return { findConfig, findFlag, findProject };
};
