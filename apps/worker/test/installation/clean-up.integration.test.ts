import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { executeInFile } from "@louver/db/test-sqlite";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";

import { setUpOwner, settings, startApp } from "#test/setup/app.ts";
import { databaseFilesIn } from "#test/setup/database-file.ts";

const moreSessions = `
WITH RECURSIVE numbers(number) AS (SELECT 1 UNION ALL SELECT number + 1 FROM numbers WHERE number < 250)
INSERT INTO louver_sessions (id, token, user_id, expires_at, created_at, updated_at)
SELECT number, number, user_id, 0, 0, 0 FROM louver_sessions, numbers`;

it.live("an installation without mails deletes ended sessions by itself", () =>
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;

    const storage = {
      resourcePersistencePath: yield* files.makeTempDirectoryScoped(),
    };

    yield* startApp(settings, storage).pipe(
      Effect.flatMap(setUpOwner),
      Effect.scoped
    );

    const { alarms, data } = yield* databaseFilesIn(
      storage.resourcePersistencePath
    );

    yield* executeInFile(data, moreSessions);

    yield* executeInFile(
      data,
      "UPDATE louver_verifications SET expires_at = 0"
    );

    yield* executeInFile(alarms, "UPDATE _cf_ALARM SET scheduled_time = 0");

    const sessions = executeInFile(data, "SELECT id FROM louver_sessions");
    const before = yield* sessions;

    yield* startApp(settings, storage);

    const after = yield* Effect.repeat(sessions, {
      schedule: Schedule.spaced("50 millis"),
      until: (rows) => rows.length === 1,
    });

    assert.lengthOf(before, 251);

    assert.lengthOf(after, 1);
  }).pipe(
    Effect.provide(Layer.merge(NodeHttpClient.layerUndici, NodeServices.layer))
  )
);
