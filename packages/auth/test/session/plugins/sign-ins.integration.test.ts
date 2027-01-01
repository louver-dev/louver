import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onPostgres, onSqlite } from "@louver/server/test-databases";
import { and, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { Services } from "#test/setup/connected-user.ts";
import { Owner, openBrowser } from "#test/setup/installation.ts";
import { overlap } from "#test/setup/overlap.ts";
import { isSignedIn, joinWithAuthenticator } from "#test/setup/two-factor.ts";

const reset = Redacted.make("a good password from a link");

onPostgres(Services, (it) => {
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

      const { first, second } = yield* overlap({
        first: remembered.signIn(email),
        second: setPassword(link, reset),
        write: "BEFORE INSERT ON louver_verifications",
      });

      const statuses = yield* Effect.all([first, second], {
        concurrency: "unbounded",
      });

      const isAccepted = yield* isSignedIn(remembered);
      const after = yield* signIns;

      assert.deepStrictEqual(statuses, [
        HttpStatus.fromLiteral("Unauthorized"),
        HttpStatus.fromLiteral("Ok"),
      ]);

      assert.isFalse(isAccepted);

      assert.strictEqual(after, before);
    })
  );
});

onSqlite(Services.pipe(Layer.provideMerge(Overtaking)), (it) => {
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
        before: 'insert into "louver_verifications"',
        first: remembered.signIn(email),
        second: setPassword(link, reset),
      });

      const isAccepted = yield* isSignedIn(remembered);
      const afterwards = yield* signIns;

      assert.deepStrictEqual(statuses, [
        HttpStatus.fromLiteral("Unauthorized"),
        HttpStatus.fromLiteral("Ok"),
      ]);

      assert.isFalse(isAccepted);

      assert.strictEqual(afterwards, before);
    })
  );
});
