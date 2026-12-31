import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { APIError } from "better-auth/api";
import { and, eq, inArray, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { hasPassword } from "#auth/has-password.ts";
import { Mails } from "#auth/mails/mails.ts";
import type { LocalizedRequest } from "#auth/mails/request-language.ts";
import { requestLanguage } from "#auth/mails/request-language.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { passwords } from "#auth/user/passwords.ts";

import {
  currentCall,
  requestRunner,
  untilClientLeaves,
} from "./request-context.ts";

const verified = new WeakMap<object, string>();

const verifiedNow = () => verified.get(currentCall()) ?? "";

/**
 * Hashes and checks passwords for Better Auth. Better Auth reads the stored hash before it asks, and
 * writes after the answer. A password that somebody changes in between counts as wrong:
 *
 * - `verify` reads the hash again.
 * - `checkSignIn` runs after a sign-in stored something. If the password changed, it deletes that
 *   again and fails.
 * - `checkChange` runs in the transaction that saves another password. It locks the user and then the
 *   old password until the end of the transaction, records the change and mails it to the user, or
 *   fails if the old password changed. The removal of a user locks the user first too.
 * - `recordLink` runs in the transaction that uses up a link, before Better Auth saves the password.
 *   It ends the other links of the user, and mails the change, except for a first password. Better
 *   Auth deletes everything that expired while it looks for a link, and that is not recorded.
 */
export const betterAuthPasswords = Effect.fnUntraced(function* (
  baseUrl: string
) {
  const languageOf = requestLanguage(baseUrl);
  const db = yield* Database;
  const { accounts, sessions, users, verifications } = yield* AuthTables;
  const canSignIn = yield* hasPassword;
  const { hash, verify } = yield* passwords;
  const audit = yield* Audit;
  const links = yield* PasswordLinks;
  const mails = yield* Mails;
  const runPromise = yield* requestRunner();

  const isStillStored = (stored: string) =>
    db.$count(accounts, eq(accounts.password, stored)).pipe(
      Effect.map((count) => count > 0),
      Effect.orDie
    );

  const checkSignIn = (table: "sessions" | "verifications", id: string) => {
    const added = { sessions, verifications }[table];

    const refuse = db
      .delete(added)
      .where(eq(added.id, id))
      .pipe(
        Effect.orDie,
        Effect.andThen(
          Effect.fail(
            new APIError("UNAUTHORIZED", {
              message: "The password changed during the sign-in",
            })
          )
        )
      );

    return isStillStored(verifiedNow()).pipe(
      Effect.flatMap((isCurrent) => (isCurrent ? Effect.void : refuse)),
      runPromise
    );
  };

  const checkChange = (request?: LocalizedRequest) => {
    const stored = verifiedNow();

    const lockUser = db
      .update(users)
      .set({ owner: sql`${users.owner}` })
      .where(
        inArray(
          users.id,
          db
            .select({ userId: accounts.userId })
            .from(accounts)
            .where(eq(accounts.password, stored))
        )
      );

    return lockUser.pipe(
      Effect.andThen(
        db
          .update(accounts)
          .set({ password: stored })
          .where(eq(accounts.password, stored))
          .returning({ userId: accounts.userId })
      ),
      Effect.orDie,
      Effect.flatMap(
        Arr.match({
          onEmpty: () =>
            Effect.fail(
              new APIError("BAD_REQUEST", {
                code: "INVALID_PASSWORD",
                message: "The password changed in the meantime",
              })
            ),
          onNonEmpty: ([{ userId }]) =>
            audit
              .record(events["user.passwordChanged"].make({ userId }))
              .pipe(
                Effect.provideService(Actor, userId),
                Effect.andThen(
                  mails.add({ language: languageOf(request), userId })
                )
              ),
        })
      ),
      runPromise
    );
  };

  const recordLink = (
    link: {
      readonly expiresAt: Date;
      readonly id: string;
      readonly value: string;
    },
    request?: LocalizedRequest
  ) =>
    Effect.gen(function* () {
      const now = yield* DateTime.nowAsDate;

      if (link.expiresAt < now) {
        return;
      }

      const userId = UserIdSchema.make(link.value);

      yield* links.keepOnly({ id: link.id, userId });

      yield* audit
        .record(events["user.passwordLinkUsed"].make({ userId }))
        .pipe(Effect.provideService(Actor, userId));

      const hadPassword = yield* db
        .$count(users, and(eq(users.id, userId), canSignIn))
        .pipe(Effect.orDie);

      if (hadPassword > 0) {
        yield* mails.add({ language: languageOf(request), userId });
      }
    }).pipe(runPromise);

  return {
    checkChange,
    checkSignIn,
    recordLink,
    hash: (password: string) =>
      hash(Redacted.make(password)).pipe(untilClientLeaves, runPromise),

    verify: ({
      hash: stored,
      password,
    }: {
      readonly hash: string;
      readonly password: string;
    }) => {
      verified.set(currentCall(), stored);

      return verify(Redacted.make(password), stored).pipe(
        Effect.flatMap((isRight) =>
          isRight ? isStillStored(stored) : Effect.succeed(false)
        ),
        untilClientLeaves,
        runPromise
      );
    },
  };
});
