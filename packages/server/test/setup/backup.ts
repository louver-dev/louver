import type { ProjectId } from "@louver/contracts/id";
import { ChangeSignal } from "@louver/db/change-signal";
import { Database } from "@louver/db/database";
import { eq, inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

/** Copies the rows of a project. `restore` replaces the project with the copy, like somebody who restores a backup while Louver runs. */
export const backUp = Effect.fnUntraced(function* (projectId: ProjectId) {
  const { announce } = yield* ChangeSignal;

  const {
    delete: remove,
    insert,
    select,
    tables,
    transaction,
  } = yield* Database;

  const {
    environments,
    flagConfigs,
    flagRevisions,
    flags,
    projects,
    segmentConfigs,
    segmentRevisions,
    segments,
  } = tables;

  const ofProject = select({ id: environments.id })
    .from(environments)
    .where(eq(environments.projectId, projectId));

  const inOrder = [
    [projects, eq(projects.id, projectId)],
    [environments, eq(environments.projectId, projectId)],
    [flags, eq(flags.projectId, projectId)],
    [segments, eq(segments.projectId, projectId)],
    [flagRevisions, inArray(flagRevisions.environmentId, ofProject)],
    [segmentRevisions, inArray(segmentRevisions.environmentId, ofProject)],
    [flagConfigs, inArray(flagConfigs.environmentId, ofProject)],
    [segmentConfigs, inArray(segmentConfigs.environmentId, ofProject)],
  ] as const;

  const copies = yield* Effect.forEach(
    inOrder,
    ([table, where]) =>
      Effect.map(select().from(table).where(where), (rows) => ({
        rows,
        table,
      })),
    { concurrency: 1 }
  );

  const ids = yield* ofProject;

  const restore = Effect.gen(function* () {
    yield* remove(projects).where(eq(projects.id, projectId));

    yield* Effect.forEach(
      copies,
      ({ rows, table }) =>
        rows.length === 0 ? Effect.void : insert(table).values([...rows]),
      { concurrency: 1, discard: true }
    );

    yield* announce([projectId, ...Arr.map(ids, ({ id }) => id)]);
  }).pipe(transaction, Effect.andThen(Effect.sleep("2 millis")));

  return { restore };
});
