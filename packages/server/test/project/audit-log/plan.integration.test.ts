import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { AuditRecordIdSchema } from "@louver/contracts/audit/event";
import type { AuditFilterSchema } from "@louver/contracts/audit/filter";
import {
  EnvironmentIdSchema,
  FlagIdSchema,
  ProjectIdSchema,
} from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import { layerFromUrl } from "@louver/db/postgres";
import { PostgresDatabase } from "@louver/db/test-postgres";
import { AuditLog } from "@louver/server/audit-log";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { storeEntries } from "#test/setup/audit-entries.ts";
import { newId } from "#test/setup/shop.ts";
import { withPlans } from "#test/setup/sqlite-plans.ts";
import { statementsOf } from "#test/setup/trace.ts";

const decodePlan = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Record(Schema.String, Schema.Unknown))
);

const manyActors = Arr.makeBy(1000, () => "ann");
const someActors = Arr.take(manyActors, 50);

const pagesOfBigLog = Effect.gen(function* () {
  const { ofInstallation, ofProject } = yield* AuditLog;
  const projectId = yield* Effect.map(newId, (id) => ProjectIdSchema.make(id));

  const newEnvironmentId = Effect.map(newId, (id) =>
    EnvironmentIdSchema.make(id)
  );

  const olderEnvironmentId = yield* newEnvironmentId;
  const environmentId = yield* newEnvironmentId;

  const projectWithNewerEntries = yield* Effect.map(newId, (id) =>
    ProjectIdSchema.make(id)
  );

  yield* Effect.forEach(
    Arr.range(1, 20),
    () =>
      storeEntries(projectId, someActors, environmentId).pipe(
        Effect.andThen(
          storeEntries(projectWithNewerEntries, someActors, olderEnvironmentId)
        )
      ),
    { concurrency: 1, discard: true }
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
    readonly place: readonly string[];
  }[] = [
    { filter: {}, index: "project", place: [projectId] },
    { filter: actor, index: "project_actor", place: [projectId, "bob"] },
    { filter: subject, index: "project_subject", place: [projectId, "member"] },
    { filter: environment, index: "environment", place: [environmentId] },
    {
      filter: { ...environment, subjects: ["flag"] },
      index: "environment",
      place: [environmentId],
    },
    {
      filter: { ...environment, ...flag },
      index: "environment",
      place: [environmentId],
    },
    {
      filter: { ...actor, ...subject },
      index: "project_subject",
      place: [projectId, "member"],
    },
    { filter: flag, index: "project_subject", place: [projectId, "flag"] },
    {
      filter: { ...actor, ...flag },
      index: "project_actor",
      place: [projectId, "bob"],
    },
    { filter: actor, index: "actor", isWhole: true, place: ["bob"] },
    { filter: subject, index: "subject", isWhole: true, place: ["member"] },
    {
      filter: { ...actor, subjects: ["signIn"] },
      index: "actor",
      isWhole: true,
      place: ["bob"],
    },
  ];

  const pages = Arr.flatMap(cases, (one) => [
    { ...one, page: one.filter, start: "z" },
    { ...one, page: { ...one.filter, before }, start: before },
  ]);

  return yield* Effect.forEach(
    pages,
    ({ index, isWhole = false, page, place, start }) => {
      const read: Effect.Effect<unknown, Forbidden | ProjectNotFound> = isWhole
        ? ofInstallation(page)
        : ofProject({ ...page, projectId });

      return statementsOf(read).pipe(
        Effect.map(Arr.join(";")),
        Effect.map((statement) => ({
          index: `louver_audit_log_${index}_idx`,
          statement: Str.replaceAll(
            Arr.reduce(
              [...place, ...place, start],
              Str.replace(statement, /(?:\?|\$\d+)$/u, "50"),
              (text, value) => Str.replace(text, /\?|\$\d+/u, `'${value}'`)
            ),
            /\?|\$\d+/gu,
            "'other'"
          ),
        }))
      );
    },
    { concurrency: 1 }
  );
}).pipe(Effect.provide(AuditLog.layer));

it.live("SQLite finds each page with the index of its filter", () =>
  Effect.gen(function* () {
    const pages = yield* withPlans(pagesOfBigLog);

    assert.deepStrictEqual(
      Arr.map(pages, ({ plan }) =>
        Arr.map(plan, (step) => Str.replace(step, / \(.*/u, ""))
      ),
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
