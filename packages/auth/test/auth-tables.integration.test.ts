import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { layerFromFile } from "@louver/db/test-node";
import { executeInFile, newFile } from "@louver/db/test-sqlite";
import { outcomeOf } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";
import { join } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const undoUpdate = [
  "UPDATE louver_sessions SET ip_address = '203.0.113.77', user_agent = 'Firefox'",
  "DELETE FROM louver_migrations WHERE name = '20270101172707_session_address'",
];

const updateWithSession = Effect.fnUntraced(function* (filename: string) {
  const { rpc } = yield* join();

  yield* Effect.forEach(
    undoUpdate,
    (statement) => executeInFile(filename, statement),
    { concurrency: 1, discard: true }
  );

  yield* AuthTables.pipe(Effect.provide(AuthTables.layer, { local: true }));

  const sessions = yield* executeInFile(
    filename,
    "SELECT ip_address, user_agent FROM louver_sessions"
  );

  const outcome = yield* outcomeOf(rpc("users.current", undefined));

  return { outcome, sessions };
});

it.live("an update forgets where people signed in, and keeps them in", () =>
  Effect.gen(function* () {
    const filename = yield* newFile;

    const { outcome, sessions } = yield* updateWithSession(filename).pipe(
      Effect.provide(
        InstallationWithOwner.pipe(Layer.provideMerge(layerFromFile(filename)))
      )
    );

    assert.deepStrictEqual(
      Arr.dedupe(Arr.map(sessions, (session) => ({ ...session }))),
      [{ ip_address: null, user_agent: null }]
    );

    assert.strictEqual(outcome, "Success");
  }).pipe(Effect.provide(NodeServices.layer))
);
