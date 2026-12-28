import {
  hashPassword,
  verifyPassword as matchesHash,
} from "better-auth/crypto";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

import { PasswordTurns } from "./password-turns.ts";

/** Hashes passwords and compares them with a hash. A hash takes about 60 ms, also for a wrong password. */
export const passwords = Effect.map(PasswordTurns, (takeTurn) => ({
  hash: (password: Redacted.Redacted) =>
    takeTurn(Effect.promise(() => password.pipe(Redacted.value, hashPassword))),
  verify: (password: Redacted.Redacted, hash: string) =>
    takeTurn(
      Effect.promise(() =>
        matchesHash({ hash, password: Redacted.value(password) })
      )
    ),
}));
