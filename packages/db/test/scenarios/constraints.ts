import assert from "node:assert/strict";

import { AuditRecordIdSchema } from "@louver/contracts/audit-event";
import { EnvironmentIdSchema, ProjectIdSchema } from "@louver/contracts/id";
import { count, eq } from "drizzle-orm";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Str from "effect/String";

import { Database } from "../../src/database.ts";
import type { UniqueViolation } from "../../src/unique-violation.ts";
import {
  bumpVersion,
  config,
  createFlag,
  newId,
  production,
  readVersion,
} from "./flag.ts";

const epoch = DateTime.toDateUtc(DateTime.makeUnsafe(0));

const isTaken = <A, R>(write: Effect.Effect<A, UniqueViolation, R>) =>
  write.pipe(
    Effect.as(false),
    Effect.catchTag("UniqueViolation", () => Effect.succeed(true))
  );

export const constraintScenarios = {
  "a taken key is a unique violation and leaves the transaction usable":
    Effect.gen(function* () {
      const { expectUnique, insert, tables, transaction } = yield* Database;
      const flag = yield* createFlag;

      const id = yield* Effect.map(newId, (uuid) =>
        EnvironmentIdSchema.make(uuid)
      );

      const isKeyTaken = yield* transaction(
        Effect.gen(function* () {
          const taken = yield* isTaken(
            expectUnique(
              insert(tables.environments).values({
                createdAt: epoch,
                ...production,
                projectId: flag.project,
                version: 1,
                id,
              })
            )
          );

          yield* bumpVersion(flag, 2);

          return taken;
        })
      );

      assert.ok(isKeyTaken);

      const versionAfterConflict = yield* readVersion(flag);

      assert.equal(versionAfterConflict, 2);
    }),

  "a taken primary key is a unique violation": Effect.gen(function* () {
    const { expectUnique, insert, tables } = yield* Database;
    const { environment, flag } = yield* createFlag;

    const isRevisionTaken = yield* isTaken(
      expectUnique(
        insert(tables.flagRevisions).values({
          createdAt: epoch,
          environmentId: environment,
          flagId: flag,
          revision: 1,
          config,
        })
      )
    );

    assert.ok(isRevisionTaken);
  }),

  "a missing parent is a defect that does not repeat the values": Effect.gen(
    function* () {
      const { expectUnique, insert, tables, transaction } = yield* Database;

      const id = yield* Effect.map(newId, (uuid) =>
        EnvironmentIdSchema.make(uuid)
      );

      const write = insert(tables.environments).values({
        createdAt: epoch,
        ...production,
        projectId: ProjectIdSchema.make(id),
        version: 1,
        id,
      });

      const exits = yield* Effect.all(
        [Effect.exit(expectUnique(write)), Effect.exit(transaction(write))],
        { concurrency: 1 }
      );

      for (const exit of exits) {
        assert.ok(Exit.isFailure(exit));

        assert.ok(Cause.hasDies(exit.cause));

        assert.ok(!Cause.hasFails(exit.cause));

        assert.ok(!exit.cause.pipe(Cause.pretty, Str.includes(id)));
      }
    }
  ),

  "a deleted project takes its flags along and leaves its audit events":
    Effect.gen(function* () {
      const db = yield* Database;
      const { auditEvents, flagConfigs, projects } = db.tables;
      const { flag, project } = yield* createFlag;

      const auditRecordId = yield* Effect.map(newId, (id) =>
        AuditRecordIdSchema.make(id)
      );

      yield* db.insert(auditEvents).values({
        createdAt: epoch,
        event: { type: "project.deleted" },
        id: auditRecordId,
        projectId: project,
        subject: "project",
      });

      yield* db.delete(projects).where(eq(projects.id, project));

      const [configs] = yield* db
        .select({ left: count() })
        .from(flagConfigs)
        .where(eq(flagConfigs.flagId, flag));

      assert.equal(configs?.left, 0);

      const remainingEvents = yield* db.$count(
        auditEvents,
        eq(auditEvents.projectId, project)
      );

      assert.equal(remainingEvents, 1);
    }),
};
