import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import { allow, exchange } from "#test/setup/assistant.ts";
import { savedAccess, withoutTable } from "#test/setup/endings.ts";
import { join, openBrowser } from "#test/setup/installation.ts";
import { Services, assistantsOf } from "#test/setup/user/connected-user.ts";

onSqlite(Services, (it) => {
  it.effect(
    "a code whose connection is not recorded connects nobody, and works again",
    () =>
      Effect.gen(function* () {
        const { client: browser, rpc } = yield* join();
        const { client: assistant } = yield* openBrowser();
        const address = yield* allow(browser);
        const before = yield* savedAccess;

        const { status } = yield* exchange(assistant, address).pipe(
          withoutTable("louver_audit_log")
        );

        const after = yield* savedAccess;
        const withoutEntry = yield* assistantsOf(rpc);

        const { status: statusAgain } = yield* exchange(assistant, address);

        const withEntry = yield* assistantsOf(rpc);

        assert.strictEqual(
          status,
          HttpStatus.fromLiteral("InternalServerError")
        );

        assert.deepStrictEqual(after, before);

        assert.lengthOf(withoutEntry, 0);

        assert.strictEqual(statusAgain, HttpStatus.fromLiteral("Ok"));

        assert.lengthOf(withEntry, 1);
      })
  );
});
