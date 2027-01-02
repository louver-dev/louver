import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import { allow, exchange } from "#test/setup/assistant.ts";
import { savedAccess, withoutTable } from "#test/setup/endings.ts";
import { join, openBrowser } from "#test/setup/installation.ts";
import { Services } from "#test/setup/user/connected-user.ts";

onSqlite(Services, (it) => {
  it.effect(
    "the start of a connection is saved only together with the audit log",
    () =>
      Effect.gen(function* () {
        const { client: browser } = yield* join();
        const { client: assistant } = yield* openBrowser();
        const address = yield* allow(browser);
        const before = yield* savedAccess;

        const { status } = yield* exchange(assistant, address).pipe(
          withoutTable("louver_audit_log")
        );

        const after = yield* savedAccess;

        assert.strictEqual(
          status,
          HttpStatus.fromLiteral("InternalServerError")
        );

        assert.deepStrictEqual(after, before);
      })
  );
});
