import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import type { EntityKey } from "@louver/contracts/key";
import type { UnwantedKeySchema } from "@louver/contracts/ruleset/key-places";
import type { Name } from "@louver/contracts/text";
import type { UnwantedKey } from "@louver/core/ruleset/without-key";
import { Database } from "@louver/db/database";
import type { SQL } from "drizzle-orm";
import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import type { EffectDrizzleQueryError as QueryFailed } from "drizzle-orm/effect-core/errors";
import type { AnySQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import type { RevisionTables } from "#server/ruleset/current-revisions.ts";

import {
  attributesWith,
  hasName,
  lossBetween,
  meansKey,
  similarIn,
} from "./configs-with-key.ts";
import type { KeyPlaces } from "./configs-with-key.ts";
import type { KeyDeletion, KeySource, StoredThing } from "./key-source.ts";
import { hasWord, inJson, mayHave } from "./key-text.ts";
import { inOnePortion, inPages, mostInMemory, withPauses } from "./portions.ts";

/** Where flags or segments and their versions are, and how to change one. */
export interface Source<Id extends string, Config> {
  readonly placesIn: (config: Config) => KeyPlaces;
  readonly replace: (
    row: SQL,
    changes: { readonly config: Config; readonly keyDeletedAt: Date }
  ) => Effect.Effect<unknown, QueryFailed>;
  /** Saves a new version of the flag or the segment with this id. */
  readonly save: (
    id: Id,
    version: {
      readonly config: Config;
      readonly environmentId: EnvironmentId;
      readonly expectedRevision: number;
      readonly projectId: ProjectId;
    }
  ) => Effect.Effect<unknown>;
  readonly tables: RevisionTables<Id, Config> & {
    readonly revisions: {
      readonly environmentId: AnySQLiteColumn<{
        data: EnvironmentId;
        notNull: true;
      }>;
      readonly revision: AnySQLiteColumn<{ data: number; notNull: true }>;
    };
    readonly thingId: AnySQLiteColumn<{ data: Id; notNull: true }>;
    readonly things: SQLiteTable & {
      readonly id: AnySQLiteColumn<{ data: Id; notNull: true }>;
      readonly key: AnySQLiteColumn<{ data: EntityKey; notNull: true }>;
      readonly name: AnySQLiteColumn<{ data: Name; notNull: true }>;
      readonly projectId: AnySQLiteColumn<{ data: ProjectId; notNull: true }>;
    };
  };
  /** The texts and values that a person writes. */
  readonly texts: SQL<string>;
  readonly type: StoredThing["type"];
  /** Makes a function that takes the key out of a version. Use the same one for all versions, so that a rule with another id has the same one everywhere. */
  readonly cleanerFor: (
    unwanted: UnwantedKey
  ) => Effect.Effect<(config: Config) => Config>;
}

/** Finds a key in all flags or in all segments, and takes it out of all their versions. A version can have 1 MiB, and a Durable Object has 128 MiB of memory, so this never reads more than 10 versions together. */
export const savedVersions = Effect.fnUntraced(function* <
  Id extends string,
  Config,
>({
  cleanerFor,
  placesIn,
  replace,
  save,
  tables,
  texts,
  type,
}: Source<Id, Config>) {
  const db = yield* Database;
  const { environments, projects } = db.tables;
  const { configs, idColumn, isCurrent, revisions } = tables;
  const { thingId, things } = tables;
  const rowOfVersion = sql`${revisions}.rowid`.mapWith(Number);
  const rowOfThing = sql`${things}.rowid`.mapWith(Number);

  const thing = {
    id: things.id,
    key: things.key,
    name: things.name,
    project: { key: projects.key, name: projects.name },
    projectId: things.projectId,
  };

  const versions = (
    { key }: typeof UnwantedKeySchema.Type,
    isMeant?: SQL,
    start?: number
  ) =>
    inPages(
      (after) =>
        db
          .select({
            ...thing,
            config: revisions.config,
            environment: environments.name,
            environmentId: revisions.environmentId,
            isInUse: sql`${configs.revision} is not null`.mapWith(Boolean),
            revision: revisions.revision,
            row: rowOfVersion,
            size: sql`octet_length(${revisions.config})`.mapWith(Number),
          })
          .from(revisions)
          .innerJoin(things, eq(things.id, thingId))
          .innerJoin(projects, eq(projects.id, things.projectId))
          .innerJoin(environments, eq(environments.id, revisions.environmentId))
          .leftJoin(configs, isCurrent)
          .where(
            and(
              gt(rowOfVersion, after),
              mayHave(revisions.config, inJson(Str.trim(key))),
              isMeant
            )
          )
          .orderBy(rowOfVersion)
          .limit(mostInMemory),
      start
    );

  type Found = Stream.Success<ReturnType<typeof versions>>;

  const placeOf = (version: {
    readonly environmentId: EnvironmentId;
    readonly id: Id;
  }) => `${version.id} ${version.environmentId}`;

  const thingOf = (found: Omit<StoredThing, "type">) => ({
    ...Struct.pick(found, ["id", "key", "name", "project", "projectId"]),
    type,
  });

  const withoutKey = Effect.fnUntraced(function* (
    unwanted: typeof UnwantedKeySchema.Type
  ) {
    const clean = yield* cleanerFor({
      ...Struct.pick(unwanted, ["key", "kind"]),
      isMeant: meansKey(unwanted),
    });

    return (config: Config) => {
      const before = placesIn(config);
      const left = clean(config);
      const after = placesIn(left);

      return {
        after,
        before,
        left,
        loss: lossBetween(before, after, unwanted),
      };
    };
  });

  const clean = Effect.fnUntraced(function* (
    { config, isInUse, row, ...version }: Found,
    take: Effect.Success<ReturnType<typeof withoutKey>>
  ) {
    const { left, loss } = take(config);

    if (loss === undefined) {
      return [];
    }

    if (isInUse) {
      yield* save(version.id, {
        ...Struct.pick(version, ["environmentId", "projectId"]),
        config: left,
        expectedRevision: version.revision,
      });
    }

    yield* replace(eq(rowOfVersion, row), {
      config: left,
      keyDeletedAt: yield* DateTime.nowAsDate,
    });

    return [{ ...thingOf(version), isInUse }];
  });

  const beginDeletion = Effect.fnUntraced(function* (
    unwanted: typeof UnwantedKeySchema.Type
  ) {
    const take = yield* withoutKey(unwanted);

    const inUse = yield* db
      .select({
        environmentId: configs.environmentId,
        id: idColumn,
        revision: configs.revision,
      })
      .from(configs);

    const lastRevisions = new Map(
      Arr.map(inUse, (version) => [placeOf(version), version.revision])
    );

    const isConfirmed = (version: Found) =>
      version.revision <= (lastRevisions.get(placeOf(version)) ?? 0);

    return {
      cleanInUse: versions(unwanted, isNotNull(configs.revision)).pipe(
        Stream.mapEffect((version) => clean(version, take)),
        Stream.flattenIterable,
        Stream.runCollect
      ),
      cleanOlder: (after) =>
        versions(unwanted, isNull(configs.revision), after).pipe(
          inOnePortion((version) =>
            isConfirmed(version) ? clean(version, take) : Effect.succeed([])
          )
        ),
    } satisfies KeyDeletion;
  });

  return {
    beginDeletion,
    inspect: (unwanted) =>
      withoutKey(unwanted).pipe(
        Effect.map((take) =>
          versions(unwanted).pipe(
            withPauses,
            Stream.map(({ config, ...version }) => {
              const { after, before, loss } = take(config);

              return {
                ...thingOf(version),
                ...Struct.pick(version, ["environment", "isInUse"]),
                attributes: attributesWith(before, unwanted.key),
                hasName: hasName(after, unwanted.key),
                loss,
                similar: similarIn(after, unwanted.key),
              };
            })
          )
        ),
        Stream.unwrap
      ),
    mentions: ({ key }) =>
      inPages((after) =>
        db
          .select({ ...thing, texts, row: rowOfThing })
          .from(things)
          .innerJoin(projects, eq(projects.id, things.projectId))
          .where(and(gt(rowOfThing, after), mayHave(texts, key)))
          .orderBy(rowOfThing)
          .limit(mostInMemory)
      ).pipe(
        Stream.filter((found) => hasWord(found.texts, key)),
        Stream.map(thingOf)
      ),
  } satisfies KeySource;
});
