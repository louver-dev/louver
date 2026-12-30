import { Database } from "@louver/db/database";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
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
 * - `checkChange` runs in the transaction that saves another password. It locks the old one until the
 *   end of the transaction, or fails if it changed.
 */
export const betterAuthPasswords = Effect.gen(function* () {
  const db = yield* Database;
  const { accounts, sessions, verifications } = yield* AuthTables;
  const { hash, verify } = yield* passwords;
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

  const checkChange = () => {
    const stored = verifiedNow();

    return db
      .update(accounts)
      .set({ password: stored })
      .where(eq(accounts.password, stored))
      .returning({ id: accounts.id })
      .pipe(
        Effect.orDie,
        Effect.flatMap((locked) =>
          Arr.isReadonlyArrayNonEmpty(locked)
            ? Effect.void
            : Effect.fail(
                new APIError("BAD_REQUEST", {
                  code: "INVALID_PASSWORD",
                  message: "The password changed in the meantime",
                })
              )
        ),
        runPromise
      );
  };

  return {
    checkChange,
    checkSignIn,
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
