import { Database } from "@louver/db/database";
import { outcomeOf } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { startAuthenticator } from "./authenticator.ts";
import type { openBrowser } from "./installation.ts";
import { join, password } from "./installation.ts";

const isAboutCodes = Schema.is(
  Schema.Struct({
    _tag: Schema.Literals(["user.backupCodesRenewed", "user.twoFactorSet"]),
    enabled: Schema.optionalKey(Schema.Boolean),
    userId: Schema.String,
  })
);

export type Browser = Effect.Success<ReturnType<typeof openBrowser>>;

export const isSignedIn = ({ rpc }: Browser) =>
  rpc("users.current", undefined).pipe(
    outcomeOf,
    Effect.map((outcome) => outcome === "Success")
  );

/** Turns on two-factor authentication for the user who is signed in. */
export const turnOn = Effect.fnUntraced(function* ({ client, post }: Browser) {
  const authenticator = yield* startAuthenticator(client, password);

  const status = yield* post("/two-factor/verify-totp", {
    code: yield* authenticator.code,
  });

  return { ...authenticator, status };
});

/** Turns off two-factor authentication for the user who is signed in. */
export const turnOff = ({ post }: Browser) =>
  post("/two-factor/disable", { password: Redacted.value(password) });

/** What the audit log says about the second factor of a user: who changed it, and whether it is on. */
export const codeEvents = Effect.fnUntraced(function* (userId: string) {
  const { select, tables } = yield* Database;

  const rows = yield* select()
    .from(tables.auditEvents)
    .orderBy(tables.auditEvents.id);

  return Arr.flatMap(rows, ({ actorId, event }) =>
    isAboutCodes(event) && event.userId === userId
      ? [[actorId, event.enabled ?? "new codes"]]
      : []
  );
});

/** A new user who needs a code from an authenticator app to sign in. */
export const joinWithAuthenticator = Effect.gen(function* () {
  const user = yield* join();

  return { ...user, authenticator: yield* turnOn(user) };
});
