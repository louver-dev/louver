import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { AuditRecordIdSchema } from "@louver/contracts/audit-event";
import { ProjectIdSchema } from "@louver/contracts/id";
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
import * as Tracer from "effect/Tracer";

import { storeEntries } from "../../setup/audit-entries.ts";
import { newId } from "../../setup/shop.ts";

const isText = Schema.is(Schema.String);

const decodePlan = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Record(Schema.String, Schema.Unknown))
);

const manyActors = Arr.makeBy(2000, () => "ann");

const pagesOfBigLog = Effect.gen(function* () {
  const { ofProject } = yield* AuditLog;
  const projectId = ProjectIdSchema.make(yield* newId);

  yield* storeEntries(projectId, manyActors);

  const projectWithNewerEntries = ProjectIdSchema.make(yield* newId);

  yield* storeEntries(projectWithNewerEntries, manyActors);

  const before = AuditRecordIdSchema.make(yield* newId);
  const spans: Tracer.NativeSpan[] = [];

  const tracer = Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);

      spans.push(span);

      return span;
    },
  });

  yield* ofProject({ projectId }).pipe(
    Effect.andThen(ofProject({ before, projectId })),
    Effect.provideService(Tracer.Tracer, tracer)
  );

  const texts = Arr.flatMap(spans, ({ attributes }) => {
    const text = attributes.get("db.query.text");

    return isText(text) ? [text] : [];
  });

  const values = [
    [projectId, projectId, "50"],
    [projectId, projectId, before, "50"],
  ];

  return Arr.zipWith(texts, values, (text, literals) =>
    Arr.reduce(literals, text, (statement, literal) =>
      Str.replace(
        statement,
        /\?|\$\d+/u,
        literal === "50" ? literal : `'${literal}'`
      )
    )
  );
}).pipe(Effect.provide(AuditLog.layer));

const projectIndex = "louver_audit_log_project_idx";

it.live("SQLite finds a page of a project with the index", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(yield* fs.makeTempDirectoryScoped(), "louver.db");
    const pages = yield* Effect.provide(pagesOfBigLog, layerFromFile(file));

    const plans = yield* Effect.forEach(
      pages,
      (page) =>
        executeInFile(file, `EXPLAIN QUERY PLAN ${page}`).pipe(
          Effect.flatMap(decodePlan)
        ),
      { concurrency: 1 }
    );

    assert.deepStrictEqual(
      Arr.map(plans, (rows) => Arr.map(rows, (row) => row["detail"])),
      [
        [
          `SEARCH louver_audit_log USING INDEX ${projectIndex} (project_id>? AND project_id<?)`,
        ],
        [
          `SEARCH louver_audit_log USING INDEX ${projectIndex} (project_id>? AND (project_id,id)<(?,?))`,
        ],
      ]
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
);

it.live("Postgres finds a page of a project with the index", () =>
  Effect.gen(function* () {
    const { execute, url } = yield* PostgresDatabase.make;
    const pages = yield* Effect.provide(pagesOfBigLog, layerFromUrl(url));

    yield* execute("ANALYZE louver_audit_log");

    const plans = yield* Effect.forEach(
      pages,
      (page) =>
        execute(`EXPLAIN (COSTS OFF) ${page}`).pipe(Effect.flatMap(decodePlan)),
      { concurrency: 1 }
    );

    assert.deepStrictEqual(
      Arr.map(plans, (rows) =>
        Arr.map(Arr.take(rows, 2), (row) => row["QUERY PLAN"])
      ),
      Arr.makeBy(2, () => [
        "Limit",
        `  ->  Index Scan Backward using ${projectIndex} on louver_audit_log`,
      ])
    );
  })
);
