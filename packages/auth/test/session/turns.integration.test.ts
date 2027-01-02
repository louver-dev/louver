import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Secrets } from "@louver/server/secrets";
import { onSqlite } from "@louver/server/test-databases";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { claim } from "#auth/session/claims.ts";
import { join, openBrowser, password } from "#test/setup/installation.ts";
import { isSignedIn, joinWithAuthenticator } from "#test/setup/two-factor.ts";
import { Services } from "#test/setup/user/connected-user.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const tooMany = HttpStatus.fromLiteral("TooManyRequests");

onSqlite(Services, (it) => {
  it.effect("many codes at the same time do not get past the limit", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const browsers = yield* Effect.replicateEffect(openBrowser(), 12);

      yield* Effect.forEach(browsers, ({ signIn }) => signIn(user.email), {
        concurrency: "unbounded",
      });

      const answers = yield* Effect.forEach(
        browsers,
        ({ post }) => post("/two-factor/verify-totp", { code: "000000" }),
        { concurrency: "unbounded" }
      );

      const compared = Arr.filter(answers, (status) => status !== tooMany);

      assert.isAtMost(compared.length, 10);

      const laptop = yield* openBrowser();

      yield* laptop.signIn(user.email);

      yield* laptop.post("/two-factor/verify-totp", {
        code: yield* authenticator.code,
      });

      const withRightCode = yield* isSignedIn(laptop);

      assert.strictEqual(withRightCode, compared.length < 10);
    })
  );

  it.effect("the right code does not help after ten wrong ones", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const browsers = yield* Effect.replicateEffect(openBrowser(), 11);

      const answers = yield* Effect.forEach(
        browsers,
        Effect.fnUntraced(function* ({ post, signIn }, index) {
          yield* signIn(user.email);

          return yield* post("/two-factor/verify-totp", {
            code: index < 10 ? "000000" : yield* authenticator.code,
          });
        }),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(answers, [
        ...Arr.replicate(unauthorized, 10),
        tooMany,
      ]);
    })
  );

  it.effect("a sign-in that expired does not wait for the user's turn", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const { user } = yield* joinWithAuthenticator;
      const { post, signIn } = yield* openBrowser();
      const sendCode = post("/two-factor/verify-totp", { code: "000000" });

      yield* signIn(user.email);

      yield* claim(`two-factor:${user.id}`, "1 minute");

      const inTime = yield* sendCode;

      yield* db
        .update(verifications)
        .set({ expiresAt: DateTime.toDate(DateTime.makeUnsafe(0)) })
        .where(eq(verifications.value, user.id));

      const tooLate = yield* sendCode;

      assert.deepStrictEqual([inTime, tooLate], [tooMany, unauthorized]);
    }).pipe(Effect.provide(Secrets.layer))
  );

  it.effect("two keys at the same time do not replace each other", () =>
    Effect.gen(function* () {
      const { post } = yield* join();

      const start = post("/two-factor/enable", {
        password: Redacted.value(password),
      });

      const answers = yield* Effect.all([start, start], {
        concurrency: "unbounded",
      });

      const afterwards = yield* start;

      assert.sameMembers(answers, [ok, tooMany]);

      assert.strictEqual(afterwards, ok);
    })
  );
});
