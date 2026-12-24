import {
  AuthSecretSchema,
  passwordLength,
} from "@louver/contracts/user/credentials";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { betterAuth } from "better-auth/minimal";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { AuthTables } from "../auth-tables.ts";
import { PasswordLinks } from "../user/password-links.ts";
import { betterAuthDatabase } from "./adapter.ts";

export const basePath = "/louver/auth";
export const clientIpHeader = "x-louver-client-ip";

export interface AuthConfig {
  /** The address of the app in the browser, for example `https://flags.example.com`. Louver rejects requests from other origins. */
  readonly baseUrl: string;
  /** The request header that contains the IP address of the client, for example `cf-connecting-ip`. Your proxy must set it on every request. Without this option, Louver uses the address of the connection. Cloudflare Workers do not have that address, so set the header there. Louver allows three sign-ins in ten seconds for each address. */
  readonly clientIpHeader?: string;
  /** Signs the session cookies. It must have at least 32 random characters, or the app does not start. A new secret signs out all users. */
  readonly secret: Redacted.Redacted;
}

const logLevels = {
  debug: "Debug",
  error: "Error",
  info: "Info",
  warn: "Warn",
} as const;

const checkSecret = Schema.decodeUnknownEffect(AuthSecretSchema);

/** Better Auth with the database and the logs of Louver. */
export const betterAuthFor = Effect.fnUntraced(function* ({
  baseUrl,
  secret,
}: AuthConfig) {
  yield* secret.pipe(checkSecret, Effect.orDie);

  const db = yield* Database;
  const { accessTokens } = yield* AuthTables;
  const { hash } = yield* PasswordLinks;
  const run = yield* FiberSet.makeRuntime();
  const runPromise = yield* FiberSet.makeRuntimePromise();

  const deleteAccessTokens = (userId: string) =>
    db
      .delete(accessTokens)
      .where(eq(accessTokens.userId, UserIdSchema.make(userId)))
      .pipe(Effect.asVoid);

  const auth = betterAuth({
    basePath,
    advanced: {
      cookiePrefix: "louver",
      ipAddress: { ipAddressHeaders: [clientIpHeader] },
    },
    baseURL: new URL(baseUrl).origin,
    database: yield* betterAuthDatabase,
    emailAndPassword: {
      disableSignUp: true,
      enabled: true,
      maxPasswordLength: passwordLength.maximum,
      minPasswordLength: passwordLength.minimum,
      onPasswordReset: ({ user }) => runPromise(deleteAccessTokens(user.id)),
      revokeSessionsOnPasswordReset: true,
    },
    logger: {
      level: "error",
      log: (level, message, ...details) => {
        run(
          Effect.logWithLevel(logLevels[level])(
            message,
            ...Arr.flatMap(details, (detail) =>
              Predicate.isError(detail) ? [Cause.die(detail)] : []
            )
          )
        );
      },
    },
    onAPIError: { throw: true },
    rateLimit: {
      customRules: { "/get-session": false, "/sign-out": false },
      enabled: true,
      storage: "database",
    },
    secret: Redacted.value(secret),
    session: { freshAge: 0 },
    telemetry: { enabled: false },
    user: {
      additionalFields: {
        owner: { defaultValue: false, input: false, type: "boolean" },
      },
    },
    verification: {
      storeIdentifier: { hash: (identifier) => runPromise(hash(identifier)) },
    },
  });

  yield* Effect.promise(() => auth.$context);

  return auth;
});
