import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import type { UserSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { events } from "@louver/server/audit";
import { onSqlite } from "@louver/server/test-databases";
import { and, eq, inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { Services } from "#test/setup/connected-user.ts";
import {
  invite,
  join,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { joinWithAuthenticator } from "#test/setup/two-factor.ts";

const wrongPassword = Redacted.make("not the right password");
const shortPassword = Redacted.make("short");

const recordedFor = Effect.fnUntraced(function* (
  userId: string,
  subjects: readonly ("accessToken" | "signIn" | "user")[] = ["signIn", "user"]
) {
  const db = yield* Database;
  const { actorId, event, id, subject } = db.tables.auditEvents;

  const rows = yield* db
    .select({ event })
    .from(db.tables.auditEvents)
    .where(and(eq(actorId, userId), inArray(subject, subjects)))
    .orderBy(id);

  return Arr.map(rows, (row) => row.event);
});

const eventsOf = ({ id: userId, name: userName }: typeof UserSchema.Type) => {
  const user = { userId, userName };

  const signedIn = (
    method: (typeof events)["user.signedIn"]["Type"]["method"]
  ) => events["user.signedIn"].make({ ...user, method });

  const linkUsed = events["user.passwordLinkUsed"].make(user);

  return {
    linkUsed,
    signedIn,
    joined: [linkUsed, signedIn("password")],
    passwordChanged: events["user.passwordChanged"].make(user),
    turnedOn: events["user.twoFactorSet"].make({ ...user, enabled: true }),
  };
};

onSqlite(Services, (it) => {
  it.effect("the audit log has each sign-in, and what the user needed", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const { joined, signedIn, turnedOn } = eventsOf(user);
      const laptop = yield* openBrowser();
      const phone = yield* openBrowser();

      yield* laptop.signIn(user.email);

      const beforeCode = yield* recordedFor(user.id);

      yield* laptop.post("/two-factor/verify-totp", {
        code: yield* authenticator.code,
        trustDevice: true,
      });

      yield* phone.signIn(user.email);

      yield* phone.post("/two-factor/verify-backup-code", {
        code: authenticator.backupCode,
      });

      yield* laptop.post("/sign-out", {});

      yield* laptop.signIn(user.email);

      const afterSignIns = yield* recordedFor(user.id);
      const signIns = yield* recordedFor(user.id, ["signIn"]);

      assert.deepStrictEqual(beforeCode, [...joined, turnedOn]);

      assert.deepStrictEqual(afterSignIns, [
        ...beforeCode,
        signedIn("appCode"),
        signedIn("backupCode"),
        signedIn("password"),
      ]);

      assert.deepStrictEqual(signIns, [
        signedIn("password"),
        signedIn("appCode"),
        signedIn("backupCode"),
        signedIn("password"),
      ]);
    })
  );

  it.effect(
    "the audit log has a new password, and each token that it ends",
    () =>
      Effect.gen(function* () {
        const { changePassword, rpc, user } = yield* join();
        const { joined, passwordChanged } = eventsOf(user);

        const { token } = yield* rpc("accessTokens.create", {
          expiresAt: Option.none(),
          limits: noLimits,
          name: NameSchema.make("A script"),
        });

        yield* changePassword();

        const recorded = yield* recordedFor(user.id);
        const [, ...ended] = yield* recordedFor(user.id, ["accessToken"]);

        assert.deepStrictEqual(recorded, [...joined, passwordChanged]);

        assert.deepStrictEqual(ended, [
          events["accessToken.deleted"].make({
            accessTokenId: token.id,
            userId: user.id,
            userName: user.name,
          }),
        ]);
      })
  );

  it.effect("what fails is not in the audit log", () =>
    Effect.gen(function* () {
      const { authenticator, changePassword, link, setPassword, user } =
        yield* joinWithAuthenticator;

      const stranger = yield* openBrowser();
      const before = yield* recordedFor(user.id);

      const statuses = yield* Effect.all(
        [
          stranger.signIn(user.email, wrongPassword),
          stranger.post("/two-factor/verify-totp", {
            code: yield* authenticator.code,
          }),
          changePassword(wrongPassword),
          setPassword(link),
        ],
        { concurrency: 1 }
      );

      const after = yield* recordedFor(user.id);

      assert.isTrue(Arr.every(statuses, (status) => status >= 400));

      assert.deepStrictEqual(after, before);
    })
  );

  it.effect("a link is in the audit log once, when it sets a password", () =>
    Effect.gen(function* () {
      const { link, setPassword, user } = yield* invite();
      const other = yield* openBrowser();

      yield* setPassword(link, shortPassword);

      const afterShortPassword = yield* recordedFor(user.id);

      const statuses = yield* Effect.all(
        [setPassword(link, password), other.setPassword(link, password)],
        { concurrency: 2 }
      );

      const recorded = yield* recordedFor(user.id);

      assert.deepStrictEqual(afterShortPassword, []);

      assert.sameMembers(statuses, [200, 400]);

      assert.deepStrictEqual(recorded, [eventsOf(user).linkUsed]);
    })
  );

  it.effect("a link that is too old is not in the audit log", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const { link, setPassword, user } = yield* invite();

      yield* db
        .update(verifications)
        .set({ expiresAt: DateTime.toDate(DateTime.makeUnsafe(0)) })
        .where(eq(verifications.value, user.id));

      const status = yield* setPassword(link);
      const recorded = yield* recordedFor(user.id);

      assert.strictEqual(status, 400);

      assert.deepStrictEqual(recorded, []);
    })
  );
});
