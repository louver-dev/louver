import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { AuditRecordIdSchema } from "@louver/contracts/audit-event";
import type { AuditFilterSchema } from "@louver/contracts/audit-filter";
import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { layerFromFile } from "@louver/db/node";
import { layerFromUrl } from "@louver/db/postgres";
import { PostgresDatabase } from "@louver/db/test-postgres";
import { executeInFile } from "@louver/db/test-sqlite";
import { AuditLog } from "@louver/server/audit-log";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { storeEntries } from "../../setup/audit-entries.ts";
import { newId } from "../../setup/shop.ts";
import { statementsOf } from "../../setup/trace.ts";

const decodePlan = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Record(Schema.String, Schema.Unknown))
);

const manyActors = Arr.makeBy(2000, () => "ann");

const pagesOfBigLog = Effect.gen(function* () {
  const { ofInstallation, ofProject } = yield* AuditLog;
  const projectId = yield* Effect.map(newId, (id) => ProjectIdSchema.make(id));

  const environmentId = yield* Effect.map(newId, (id) =>
    EnvironmentIdSchema.make(id)
  );

  yield* storeEntries(projectId, manyActors);

  const projectWithNewerEntries = yield* Effect.map(newId, (id) =>
    ProjectIdSchema.make(id)
  );

  yield* storeEntries(projectWithNewerEntries, manyActors);

  const before = yield* Effect.map(newId, (id) => AuditRecordIdSchema.make(id));
  const flagId = yield* Effect.map(newId, (id) => FlagIdSchema.make(id));
  const flag = { flagIds: [flagId] };
  const actor = { actorIds: ["bob"] };
  const environment = { environmentIds: [environmentId] };
  const subject = { subjects: ["member"] } as const;

  const cases: readonly {
    readonly filter: typeof AuditFilterSchema.Type;
    readonly index: string;
    readonly isWhole?: boolean;
    readonly others?: readonly string[];
    readonly place: readonly string[];
  }[] = [
    { filter: {}, index: "project", place: [projectId] },
    { filter: actor, index: "project_actor", place: [projectId, "bob"] },
    { filter: subject, index: "project_subject", place: [projectId, "member"] },
    {
      filter: environment,
      index: "environment",
      others: [projectId],
      place: [environmentId],
    },
    {
      filter: { ...actor, ...subject },
      index: "project_subject",
      others: ["bob"],
      place: [projectId, "member"],
    },
    {
      filter: flag,
      index: "project_subject",
      others: [flagId],
      place: [projectId, "flag"],
    },
    {
      filter: { ...actor, ...flag },
      index: "project_actor",
      others: ["flag", flagId],
      place: [projectId, "bob"],
    },
    { filter: actor, index: "actor", isWhole: true, place: ["bob"] },
    { filter: subject, index: "subject", isWhole: true, place: ["member"] },
  ];

  const pages = Arr.flatMap(cases, (one) => [
    { ...one, page: one.filter, start: "z" },
    { ...one, page: { ...one.filter, before }, start: before },
  ]);

  return yield* Effect.forEach(
    pages,
    ({ index, isWhole = false, others = [], page, place, start }) => {
      const read: Effect.Effect<unknown, Forbidden | ProjectNotFound> = isWhole
        ? ofInstallation(page)
        : ofProject({ ...page, projectId });

      return statementsOf(read).pipe(
        Effect.map(Arr.join(";")),
        Effect.map((statement) => ({
          index: `louver_audit_log_${index}_idx`,
          statement: Arr.reduce(
            [...place, ...place, start, ...others],
            Str.replace(statement, /(?:\?|\$\d+)$/u, "50"),
            (text, value) => Str.replace(text, /\?|\$\d+/u, `'${value}'`)
          ),
        }))
      );
    },
    { concurrency: 1 }
  );
}).pipe(Effect.provide(AuditLog.layer));

it.live("SQLite finds each page with the index of its filter", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped();
    const file = path.join(directory, "louver.db");
    const pages = yield* Effect.provide(pagesOfBigLog, layerFromFile(file));

    const plans = yield* Effect.forEach(
      pages,
      ({ statement }) =>
        executeInFile(file, `EXPLAIN QUERY PLAN ${statement}`).pipe(
          Effect.flatMap(decodePlan),
          Effect.map(
            Arr.map((row) => Str.replace(String(row["detail"]), / \(.*/u, ""))
          )
        ),
      { concurrency: 1 }
    );

    assert.deepStrictEqual(
      plans,
      Arr.map(pages, ({ index }) => [
        `SEARCH louver_audit_log USING INDEX ${index}`,
      ])
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
);

it.live("Postgres finds each page with the index of its filter", () =>
  Effect.gen(function* () {
    const { execute, url } = yield* PostgresDatabase.make;
    const pages = yield* Effect.provide(pagesOfBigLog, layerFromUrl(url));

    yield* execute("ANALYZE louver_audit_log");

    const plans = yield* Effect.forEach(
      pages,
      ({ statement }) =>
        execute(`EXPLAIN (COSTS OFF) ${statement}`).pipe(
          Effect.flatMap(decodePlan),
          Effect.map((rows) =>
            Arr.map(Arr.take(rows, 2), (row) => row["QUERY PLAN"])
          )
        ),
      { concurrency: 1 }
    );

    assert.deepStrictEqual(
      plans,
      Arr.map(pages, ({ index }) => [
        "Limit",
        `  ->  Index Scan Backward using ${index} on louver_audit_log`,
      ])
    );
  })
);
