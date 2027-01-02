import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import { gt } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import { AuthTables } from "#auth/auth-tables.ts";
import { allow, exchange } from "#test/setup/assistant.ts";
import {
  invite,
  join,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { joinWithAuthenticator, needsCode } from "#test/setup/two-factor.ts";
import { Services } from "#test/setup/user/connected-user.ts";

const badRequest = HttpStatus.fromLiteral("BadRequest");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const over = DateTime.toDate(DateTime.makeUnsafe(0));

const expiredEntries = Effect.gen(function* () {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const invited = yield* invite();
  const { authenticator, user } = yield* joinWithAuthenticator;
  const trusted = yield* openBrowser();
  const started = yield* openBrowser();
  const { client } = yield* join();

  yield* trusted.signIn(user.email);

  yield* trusted.post("/two-factor/verify-backup-code", {
    code: authenticator.backupCode,
    trustDevice: true,
  });

  const asksTrusted = needsCode(trusted, user.email, password);
  const askedBefore = yield* asksTrusted;

  yield* started.signIn(user.email);

  const address = yield* allow(client);

  yield* db
    .update(verifications)
    .set({ expiresAt: over })
    .where(gt(verifications.expiresAt, over));

  return {
    askedBefore,
    asksTrusted,
    exchange: Effect.map(exchange(client, address), ({ status }) => status),
    sendCode: Effect.flatMap(authenticator.code, (code) =>
      started.post("/two-factor/verify-totp", { code })
    ),
    setPassword: invited.setPassword(invited.link),
  };
});

onSqlite(Services, (it) => {
  it.effect("an expired link or code is refused before the clean-up", () =>
    Effect.gen(function* () {
      const { askedBefore, asksTrusted, ...requests } = yield* expiredEntries;
      const asked = yield* asksTrusted;
      const statuses = yield* Effect.all(requests, { concurrency: 1 });

      assert.deepStrictEqual([askedBefore, asked], [false, true]);

      assert.deepStrictEqual(statuses, {
        exchange: badRequest,
        sendCode: unauthorized,
        setPassword: badRequest,
      });
    })
  );
});
