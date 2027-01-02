import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { hasPassword } from "#auth/has-password.ts";
import { Mails } from "#auth/mails/mails.ts";
import type { LocalizedRequest } from "#auth/mails/request-language.ts";
import { requestLanguage } from "#auth/mails/request-language.ts";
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
 * - `checkSignIn` runs in the transaction of a sign-in, after the session is stored. If the password
 *   changed, it fails, and nothing of the sign-in is saved.
 * - `checkChange` runs in the transaction that saves another password. It records the change and mails
 *   it to the user, or fails if the old password changed.
 * - `recordLink` runs in the transaction that uses up a link, before Better Auth saves the password.
 *   It mails the change, except for a first password. If the link ended in the meantime, Better Auth
 *   refuses the request, and nothing of it is saved.
 */
export const betterAuthPasswords = Effect.fnUntraced(function* (
  baseUrl: string
) {
  const languageOf = requestLanguage(baseUrl);
  const db = yield* Database;
  const { accounts, users } = yield* AuthTables;
  const canSignIn = yield* hasPassword;
  const { hash, verify } = yield* passwords;
  const audit = yield* Audit;
  const mails = yield* Mails;
  const runPromise = yield* requestRunner();

  const isStillStored = (stored: string) =>
    db.$count(accounts, eq(accounts.password, stored)).pipe(
      Effect.map((count) => count > 0),
      Effect.orDie
    );

  const checkSignIn = () =>
    isStillStored(verifiedNow()).pipe(
      Effect.flatMap((isCurrent) =>
        isCurrent
          ? Effect.void
          : Effect.fail(
              new APIError("UNAUTHORIZED", {
                message: "The password changed during the sign-in",
              })
            )
      ),
      runPromise
    );

  const checkChange = (request?: LocalizedRequest) => {
    const changing = db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(eq(accounts.password, verifiedNow()));

    return changing.pipe(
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
    link: { readonly value: string },
    request?: LocalizedRequest
  ) =>
    Effect.gen(function* () {
      const userId = UserIdSchema.make(link.value);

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
