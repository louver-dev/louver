import { Database } from "@louver/db/database";
import { eq, gt, inArray } from "drizzle-orm";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";

import type { join } from "./installation.ts";
import { Owner, openBrowser } from "./installation.ts";
import { turnOn } from "./two-factor.ts";

const otherPassword = Redacted.make("a good password from a link");

const ending = <A, E, R>(request: Effect.Effect<A, E, R>) =>
  request.pipe(Effect.asVoid, Effect.orDie);

/** The ways in which the session of a user can end. The user must not need a code to sign in. */
export const endingsOf = Effect.fnUntraced(function* (
  user: Effect.Success<ReturnType<typeof join>>
) {
  const owner = yield* Owner;
  const db = yield* Database;
  const { sessions } = yield* AuthTables;
  const elsewhere = yield* openBrowser();
  const { email, id: userId } = user.user;
  const link = yield* owner.createLink(userId);

  yield* elsewhere.signIn(email);

  return {
    expiry: db
      .update(sessions)
      .set({ expiresAt: DateTime.toDate(DateTime.makeUnsafe(0)) })
      .where(eq(sessions.userId, userId))
      .pipe(ending),
    newPassword: elsewhere.changePassword().pipe(ending),
    passwordLink: elsewhere.setPassword(link, otherPassword).pipe(ending),
    removal: owner.rpc("users.remove", { userId }).pipe(ending),
    revocation: elsewhere.post("/revoke-other-sessions", {}).pipe(ending),
    signOut: user.post("/sign-out", {}).pipe(ending),
    twoFactor: turnOn(user).pipe(ending),
  };
});

/** Everything that gives access, and the audit log. The `verifications` of a user are links for a password, started sign-ins and trusted browsers. */
export const savedAccess = Effect.gen(function* () {
  const db = yield* Database;
  const auth = yield* AuthTables;
  const now = yield* DateTime.nowAsDate;
  const { auditEvents, members, projects, sdkKeys } = db.tables;

  return yield* Effect.all(
    {
      accessTokens: db.select().from(auth.accessTokens),
      accounts: db.select().from(auth.accounts),
      assistants: db.select().from(auth.assistants),
      auditEvents: db.select().from(auditEvents),
      mailBrand: db.select().from(auth.mailBrand),
      mails: db.select().from(auth.mails),
      members: db.select().from(members),
      projects: db.select().from(projects),
      sdkKeys: db.select().from(sdkKeys),
      sessions: db
        .select()
        .from(auth.sessions)
        .where(gt(auth.sessions.expiresAt, now)),
      twoFactors: db.select().from(auth.twoFactors),
      users: db.select().from(auth.users),
      verifications: db
        .select()
        .from(auth.verifications)
        .where(
          inArray(
            auth.verifications.value,
            db.select({ id: auth.users.id }).from(auth.users)
          )
        ),
    },
    { concurrency: 1 }
  );
});

const migrate = Effect.fnUntraced(function* (statement: string) {
  const db = yield* Database;
  const migration = SecureRandom.uuidV7Unsafe();

  yield* db.addTables({ migrations: { [migration]: statement }, tables: {} });
});

const renameTable = (from: string, to: string) =>
  migrate(`ALTER TABLE ${from} RENAME TO ${to}`);

/** Runs an effect while nobody can delete rows of `table`. */
export const withoutDeletesIn =
  (table: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      migrate(
        `CREATE TRIGGER louver_kept BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT, 'kept'); END`
      ),
      () => effect,
      () => migrate("DROP TRIGGER louver_kept").pipe(Effect.orDie)
    );

/** Runs an effect while no transaction that adds to the audit log can commit. */
export const withoutCommits = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.andThen(
      migrate(
        "CREATE TABLE louver_unfinished (user_id TEXT REFERENCES louver_users (id) DEFERRABLE INITIALLY DEFERRED)"
      ),
      migrate(
        "CREATE TRIGGER louver_never_done AFTER INSERT ON louver_audit_log BEGIN INSERT INTO louver_unfinished VALUES ('nobody'); END"
      )
    ),
    () => effect,
    () =>
      Effect.andThen(
        migrate("DROP TRIGGER louver_never_done"),
        migrate("DROP TABLE louver_unfinished")
      ).pipe(Effect.orDie)
  );

/** Runs an effect while `table` is missing, so that nothing can be saved in it. */
export const withoutTable =
  (table: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      renameTable(table, "louver_lost"),
      () => effect,
      () => renameTable("louver_lost", table).pipe(Effect.orDie)
    );
