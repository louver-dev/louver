import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import {
  savedAccess,
  withoutCommits,
  withoutTable,
} from "#test/setup/endings.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";
import { Log } from "#test/setup/log.ts";
import { isSignedIn, joinWithAuthenticator } from "#test/setup/two-factor.ts";
import { Services } from "#test/setup/user/connected-user.ts";

const reset = Redacted.make("a good password from a link");

const internalServerError = HttpStatus.fromLiteral("InternalServerError");
const ok = HttpStatus.fromLiteral("Ok");

const WithLog = Services.pipe(
  Layer.provideMerge(Overtaking),
  Layer.provideMerge(Log.layer)
);

const withoutEntry = withoutTable("louver_audit_log");

const signInTwice = Effect.fnUntraced(function* <E, R>(
  userId: string,
  signIn: Effect.Effect<number, E, R>,
  failing = withoutEntry(signIn)
) {
  const log = yield* Log;
  const before = yield* savedAccess;
  const { length: start } = log;

  const failed = yield* failing;
  const after = yield* savedAccess;
  const next = yield* signIn;

  const logged = Arr.filter(
    Arr.drop(log, start),
    (line) => Str.includes("Signed in")(line) && Str.includes(userId)(line)
  );

  assert.deepStrictEqual(after, before);

  assert.deepStrictEqual(
    [failed, next, logged.length],
    [internalServerError, ok, 1]
  );
});

onSqlite(WithLog, (it) => {
  it.effect.each(["entry", "commit"] as const)(
    "a password whose sign-in gets no %s signs nobody in",
    (missing) =>
      Effect.gen(function* () {
        const { user } = yield* join();
        const { signIn } = yield* openBrowser();

        const attempt = signIn(user.email);

        const failing = {
          commit: withoutCommits(attempt),
          entry: withoutEntry(attempt),
        }[missing];

        yield* signInTwice(user.id, attempt, failing);
      })
  );

  it.effect.each(["backup code", "code from the app"] as const)(
    "a %s whose sign-in is not recorded signs nobody in, and works again",
    (kind) =>
      Effect.gen(function* () {
        const { authenticator, user } = yield* joinWithAuthenticator;
        const { post, signIn } = yield* openBrowser();

        const enter = {
          "backup code": post("/two-factor/verify-backup-code", {
            code: authenticator.backupCode,
          }),
          "code from the app": post("/two-factor/verify-totp", {
            code: yield* authenticator.code,
          }),
        }[kind];

        yield* signIn(user.email);

        yield* signInTwice(user.id, enter);
      })
  );

  it.effect("a password works although the old session ends meanwhile", () =>
    Effect.gen(function* () {
      const browser = yield* join();
      const { email } = browser.user;

      const statuses = yield* overtake({
        before: "transaction",
        first: browser.signIn(email),
        second: browser.post("/sign-out", {}),
      });

      assert.deepStrictEqual(statuses, [ok, ok]);
    })
  );

  it.effect("the audit log has no sign-in that a new password ends", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { auditEvents } = db.tables;
      const { createLink } = yield* Owner;
      const { authenticator, setPassword, user } = yield* joinWithAuthenticator;
      const { email, id: userId } = user;
      const link = yield* createLink(userId);
      const remembered = yield* openBrowser();

      yield* remembered.signIn(email);

      yield* remembered.post("/two-factor/verify-totp", {
        code: yield* authenticator.code,
        trustDevice: true,
      });

      yield* remembered.post("/sign-out", {});

      const signIns = db.$count(
        auditEvents,
        and(eq(auditEvents.actorId, userId), eq(auditEvents.subject, "signIn"))
      );

      const before = yield* signIns;

      const statuses = yield* overtake({
        before: "transaction",
        first: remembered.signIn(email),
        second: setPassword(link, reset),
      });

      const isAccepted = yield* isSignedIn(remembered);
      const afterwards = yield* signIns;
      const { sessions } = yield* savedAccess;

      assert.deepStrictEqual(statuses, [
        HttpStatus.fromLiteral("Unauthorized"),
        ok,
      ]);

      assert.isFalse(isAccepted);

      assert.isFalse(
        Arr.some(sessions, (session) => session.userId === userId)
      );

      assert.strictEqual(afterwards, before);
    })
  );
});
