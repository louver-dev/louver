import { Database } from "@louver/db/database";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../auth-tables.ts";
import { passwords } from "../user/passwords.ts";
import { requestRunner, untilClientLeaves } from "./request-context.ts";

/** Hashes and checks passwords for Better Auth. Better Auth reads the stored hash before it asks, so a password that somebody changed in the meantime counts as wrong. */
export const betterAuthPasswords = Effect.gen(function* () {
  const db = yield* Database;
  const { accounts } = yield* AuthTables;
  const { hash, verify } = yield* passwords;
  const runPromise = yield* requestRunner();

  const isStillStored = (stored: string) =>
    db.$count(accounts, eq(accounts.password, stored)).pipe(
      Effect.map((count) => count > 0),
      Effect.orDie
    );

  return {
    hash: (password: string) =>
      hash(Redacted.make(password)).pipe(untilClientLeaves, runPromise),

    verify: ({
      hash: stored,
      password,
    }: {
      readonly hash: string;
      readonly password: string;
    }) =>
      verify(Redacted.make(password), stored).pipe(
        Effect.flatMap((isRight) =>
          isRight ? isStillStored(stored) : Effect.succeed(false)
        ),
        untilClientLeaves,
        runPromise
      ),
  };
});
