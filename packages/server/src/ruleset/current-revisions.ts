import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Segment } from "@louver/core/ruleset/segment";
import type { Tables } from "@louver/db/database";
import { Database } from "@louver/db/database";
import type { SQL } from "drizzle-orm";
import { and, eq, inArray } from "drizzle-orm";
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import {
  isCurrentRevision,
  isCurrentSegmentRevision,
} from "./current-config.ts";
import type { ServedEnvironment } from "./served-environments.ts";

const mostIdsInQuery = 50;

/** A saved configuration of a flag or a segment, with who saved it. */
export interface SavedConfig<Id, Config> {
  readonly actorId: string | null;
  readonly config: Config;
  readonly createdAt: Date;
  readonly environmentId: EnvironmentId;
  readonly id: Id;
  readonly revision: number;
}

type Revision<Id> = Omit<SavedConfig<Id, unknown>, "actorId" | "config">;

/** What a reader kept from the current revision of each flag or segment. */
export type CurrentRevisions<Value> = ReadonlyMap<
  EnvironmentId,
  {
    readonly byId: ReadonlyMap<
      string,
      {
        readonly revision: number;
        readonly savedAt: number;
        readonly value: Value;
      }
    >;
    readonly rulesId: string;
  }
>;

const findKept = <Value>(
  before: CurrentRevisions<Value>,
  { createdAt, environmentId, id, revision }: Revision<string>
) => {
  const kept = before.get(environmentId)?.byId.get(id);

  return kept?.revision === revision && kept.savedAt === createdAt.getTime()
    ? kept
    : undefined;
};

/** The tables with the configurations of flags or segments. */
export interface RevisionTables<Id, Config> {
  readonly configs: SQLiteTable & {
    readonly environmentId: AnySQLiteColumn<{
      data: EnvironmentId;
      notNull: true;
    }>;
    readonly revision: AnySQLiteColumn<{ data: number; notNull: true }>;
  };
  /** The column of `configs` with the ID of the flag or segment. */
  readonly idColumn: AnySQLiteColumn<{ data: Id; notNull: true }>;
  /** The name of the column with this ID, which is the same in both tables. */
  readonly idName: "flagId" | "segmentId";
  readonly isCurrent: SQL | undefined;
  /** The same column of `revisions`. */
  readonly savedIdColumn: AnySQLiteColumn<{ data: Id; notNull: true }>;
  readonly revisions: RevisionTables<Id, Config>["configs"] & {
    readonly actorId: AnySQLiteColumn<{ data: string; notNull: false }>;
    readonly config: AnySQLiteColumn<{ data: Config; notNull: true }>;
    readonly createdAt: AnySQLiteColumn<{ data: Date; notNull: true }>;
    readonly keyDeletedAt: AnySQLiteColumn<{ data: Date; notNull: false }>;
  };
}

/** Reads the configurations of flags with `currentRevisionsReader`. */
export const savedFlags = (tables: Tables) =>
  ({
    configs: tables.flagConfigs,
    idColumn: tables.flagConfigs.flagId,
    idName: "flagId",
    isCurrent: isCurrentRevision(tables),
    revisions: tables.flagRevisions,
    savedIdColumn: tables.flagRevisions.flagId,
  }) satisfies RevisionTables<string, FlagConfig>;

/** Reads the configurations of segments with `currentRevisionsReader`. */
export const savedSegments = (tables: Tables) =>
  ({
    configs: tables.segmentConfigs,
    idColumn: tables.segmentConfigs.segmentId,
    idName: "segmentId",
    isCurrent: isCurrentSegmentRevision(tables),
    revisions: tables.segmentRevisions,
    savedIdColumn: tables.segmentRevisions.segmentId,
  }) satisfies RevisionTables<string, Segment>;

/** Creates a reader of the current revision of each flag or segment in the given environments of a project. It returns what `keep` takes from each one. Pass what it returned last: it then loads the configurations that somebody saved since then, and all other values stay the same objects. If more than 50 are new, or some in several environments, it can load a few that it knows, too. It recognizes a saved configuration by its revision number and the millisecond when it was saved. The clock can go back, but two cases stay unnoticed until the next save or a restart: somebody edits a configuration directly in the database, or somebody restores a backup and then saves the same flag or segment with the same revision number in the same millisecond as the lost save. */
export const currentRevisionsReader = Effect.fnUntraced(function* <
  Id extends string,
  Config,
  Value,
>(
  savedIn: (tables: Tables) => RevisionTables<Id, Config>,
  keep: (saved: SavedConfig<Id, Config>) => Value
) {
  const db = yield* Database;
  const { configs, idColumn, isCurrent, revisions } = savedIn(db.tables);

  const columns = {
    createdAt: revisions.createdAt,
    environmentId: configs.environmentId,
    id: idColumn,
    revision: configs.revision,
  };

  const findRevisions = (where: SQL | undefined) =>
    db
      .select(columns)
      .from(configs)
      .crossJoin(revisions)
      .where(and(where, isCurrent));

  const readConfigs = (where: SQL | undefined) =>
    db
      .select({
        ...columns,
        actorId: revisions.actorId,
        config: revisions.config,
      })
      .from(configs)
      .crossJoin(revisions)
      .where(and(where, isCurrent));

  const isIn = (
    projectId: ProjectId,
    [first, ...others]: Arr.NonEmptyReadonlyArray<ServedEnvironment>
  ) =>
    others.length === 0
      ? eq(configs.environmentId, first.id)
      : inArray(
          configs.environmentId,
          db
            .select({ id: db.tables.environments.id })
            .from(db.tables.environments)
            .where(eq(db.tables.environments.projectId, projectId))
        );

  const keepSaved = (saved: SavedConfig<Id, Config>) => ({
    revision: saved.revision,
    savedAt: saved.createdAt.getTime(),
    value: keep(saved),
  });

  const readKnown = Effect.fnUntraced(function* (
    isInChanged: SQL,
    before: CurrentRevisions<Value>
  ) {
    const found = yield* findRevisions(isInChanged);

    const known = Arr.map(
      found,
      (revision) => [revision, findKept(before, revision)] as const
    );

    const newIds = Arr.dedupe(
      Arr.flatMap(known, ([{ id }, kept]) => (kept === undefined ? [id] : []))
    );

    const isNew =
      newIds.length > mostIdsInQuery ? undefined : inArray(idColumn, newIds);

    const saved =
      newIds.length === 0 ? [] : yield* readConfigs(and(isInChanged, isNew));

    return [
      ...Arr.flatMap(known, ([revision, kept]) =>
        kept === undefined ? [] : [[revision, kept] as const]
      ),
      ...Arr.map(
        saved,
        (row) => [row, findKept(before, row) ?? keepSaved(row)] as const
      ),
    ];
  });

  return Effect.fnUntraced(function* (
    {
      environments,
      projectId,
    }: {
      readonly environments: readonly ServedEnvironment[];
      readonly projectId: ProjectId;
    },
    before: CurrentRevisions<Value> = new Map()
  ) {
    const changed = Arr.filter(
      environments,
      ({ id, rulesId }) => before.get(id)?.rulesId !== rulesId
    );

    const readChanged = Effect.fnUntraced(function* (
      some: Arr.NonEmptyReadonlyArray<ServedEnvironment>
    ) {
      const isInChanged = isIn(projectId, some);

      if (before.size > 0) {
        return yield* readKnown(isInChanged, before);
      }

      const saved = yield* readConfigs(isInChanged);

      return Arr.map(saved, (row) => [row, keepSaved(row)] as const);
    });

    const read = Map.groupBy(
      Arr.isReadonlyArrayNonEmpty(changed) ? yield* readChanged(changed) : [],
      ([{ environmentId }]) => environmentId
    );

    const byIdIn = ({ id, rulesId }: ServedEnvironment) => {
      const known = before.get(id);

      return known?.rulesId === rulesId
        ? known.byId
        : new Map(
            Arr.map(read.get(id) ?? [], ([revision, kept]) => [
              revision.id,
              kept,
            ])
          );
    };

    return new Map(
      Arr.map(environments, (environment) => [
        environment.id,
        { byId: byIdIn(environment), rulesId: environment.rulesId },
      ])
    ) satisfies CurrentRevisions<Value>;
  });
});
