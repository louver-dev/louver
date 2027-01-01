import type { ProjectId } from "@louver/contracts/id";
import { Environments } from "@louver/server/environments";
import { Flags } from "@louver/server/flags";
import { Projects } from "@louver/server/projects";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { note } from "./call-log.ts";
import type { Refused, ServerError } from "./refused.ts";
import { refuse, refuseUnknown } from "./refused.ts";

const findKey = <Item extends { readonly key: string }>(
  items: readonly Item[],
  key: string,
  refusal: ReturnType<typeof refuseUnknown>
) =>
  Arr.findFirst(items, (item) => item.key === key).pipe(
    Option.match({ onNone: () => refusal, onSome: Effect.succeed })
  );

const noteOf = {
  flag: (flagId: string) => note({ flagId }),
  segment: (segmentId: string) => note({ segmentId }),
};

/** Finds the projects, environments, flags and segments that belong to the keys of an assistant. It has one function for each kind. */
export const findByKey = Effect.gen(function* () {
  const environments = yield* Environments;
  const flags = yield* Flags;
  const projects = yield* Projects;
  const segments = yield* Segments;

  const findProject = Effect.fnUntraced(function* (project: string) {
    const all = yield* projects.list;

    const found = yield* findKey(
      all,
      project,
      refuseUnknown("project", project)
    );

    yield* note({ projectId: found.id });

    return found;
  });

  const findInProject = Effect.fnUntraced(function* <
    Item extends { readonly id: string; readonly key: string },
    E extends ServerError,
  >(
    project: string,
    list: (projectId: ProjectId) => Effect.Effect<readonly Item[], E>,
    find: {
      readonly key: string;
      readonly kind: keyof typeof noteOf;
    }
  ) {
    const { id } = yield* findProject(project);
    const all = yield* list(id).pipe(Effect.catch(refuse(project)));

    const found = yield* findKey(
      all,
      find.key,
      refuseUnknown(find.kind, project)
    );

    yield* noteOf[find.kind](found.id);

    return found;
  });

  const findFlag = (keys: {
    readonly flag: string;
    readonly project: string;
  }) =>
    findInProject(keys.project, flags.list, {
      key: keys.flag,
      kind: "flag",
    });

  const findSegment = (keys: {
    readonly project: string;
    readonly segment: string;
  }) =>
    findInProject(keys.project, segments.list, {
      key: keys.segment,
      kind: "segment",
    });

  const findEnvironment = Effect.fnUntraced(function* (
    projectId: ProjectId,
    keys: { readonly environment: string; readonly project: string }
  ) {
    const all = yield* environments
      .list(projectId)
      .pipe(Effect.catch(refuse(keys.project)));

    return yield* findKey(
      all,
      keys.environment,
      refuseUnknown("environment", keys.project)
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

    yield* note({ environmentId });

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
