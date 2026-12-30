import type { ProjectId } from "@louver/contracts/id";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";

import { requireVisible } from "#server/project/access.ts";

import type { CurrentRevisions, SavedConfig } from "./current-revisions.ts";

/** Shows a saved configuration in the overview of a flag or a segment. */
export const showSaved =
  <Config, Summary extends object>(summaryOf: (config: Config) => Summary) =>
  ({
    config,
    environmentId,
    revision,
    ...saved
  }: SavedConfig<string, Config>) => ({
    environmentId,
    lastChange: Struct.pick(saved, ["actorId", "createdAt"]),
    revision,
    ...summaryOf(config),
  });

/** Shows a flag or a segment in each environment, with `unsaved` where nobody has configured it. */
export const inEachEnvironment = <Shown, Summary extends object>(
  revisions: CurrentRevisions<Shown>,
  id: string,
  unsaved: Summary
) =>
  Array.from(
    revisions,
    ([environmentId, { byId }]) =>
      byId.get(id)?.value ?? { environmentId, revision: 0, ...unsaved }
  );

/** Reads an overview for a caller. It fails with `ProjectNotFound` if the caller has no role in the project. */
export const visibleItems =
  <Item, E, R>(
    read: (
      projectId: ProjectId
    ) => Effect.Effect<{ readonly items: readonly Item[] }, E, R>
  ) =>
  (projectId: ProjectId) =>
    Effect.andThen(
      requireVisible(projectId),
      Effect.map(read(projectId), ({ items }) => items)
    );
