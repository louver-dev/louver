import type { ProjectId } from "@louver/contracts/id";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import type { ServerError } from "./refused.ts";
import { Refused, refuse, unknownKey } from "./refused.ts";

const findKey = <Item extends { readonly key: string }>(
  items: readonly Item[],
  key: string,
  message: string
) =>
  Arr.findFirst(items, (item) => item.key === key).pipe(
    Effect.fromOption(() => new Refused({ message }))
  );

/** Finds the projects, environments, flags and segments that belong to the keys of an assistant. It has one function for each kind. */
export const findByKey = Effect.gen(function* () {
  const environments = yield* Environments;
  const flags = yield* Flags;
  const projects = yield* Projects;
  const segments = yield* Segments;

  const findProject = Effect.fnUntraced(function* (project: string) {
    const all = yield* projects.list;

    return yield* findKey(all, project, unknownKey.project(project));
  });

  const findInProject = Effect.fnUntraced(function* <
    Item extends { readonly key: string },
    E extends ServerError,
  >(
    project: string,
    list: (projectId: ProjectId) => Effect.Effect<readonly Item[], E>,
    find: { readonly key: string; readonly message: string }
  ) {
    const { id } = yield* findProject(project);
    const all = yield* list(id).pipe(Effect.mapError(refuse(project)));

    return yield* findKey(all, find.key, find.message);
  });

  const findFlag = (keys: {
    readonly flag: string;
    readonly project: string;
  }) =>
    findInProject(keys.project, flags.list, {
      key: keys.flag,
      message: unknownKey.flag(keys.project),
    });

  const findSegment = (keys: {
    readonly project: string;
    readonly segment: string;
  }) =>
    findInProject(keys.project, segments.list, {
      key: keys.segment,
      message: unknownKey.segment(keys.project),
    });

  const findEnvironment = Effect.fnUntraced(function* (
    projectId: ProjectId,
    keys: { readonly environment: string; readonly project: string }
  ) {
    const all = yield* environments
      .list(projectId)
      .pipe(Effect.mapError(refuse(keys.project)));

    return yield* findKey(
      all,
      keys.environment,
      unknownKey.environment(keys.project)
    );
  });

  const inEnvironment = Effect.fnUntraced(function* <
    Found extends { readonly projectId: ProjectId },
    Ref extends object,
  >(
    keys: { readonly environment: string; readonly project: string },
    find: Effect.Effect<Found, Refused>,
    refOf: (found: Found) => Ref
  ) {
    const found = yield* find;
    const { projectId } = found;
    const { id: environmentId } = yield* findEnvironment(projectId, keys);

    return { ...refOf(found), environmentId, projectId };
  });

  const findConfig = (keys: {
    readonly environment: string;
    readonly flag: string;
    readonly project: string;
  }) => inEnvironment(keys, findFlag(keys), ({ id }) => ({ flagId: id }));

  const findSegmentConfig = (keys: {
    readonly environment: string;
    readonly project: string;
    readonly segment: string;
  }) => inEnvironment(keys, findSegment(keys), ({ id }) => ({ segmentId: id }));

  return {
    findConfig,
    findEnvironment,
    findFlag,
    findProject,
    findSegment,
    findSegmentConfig,
  };
});
