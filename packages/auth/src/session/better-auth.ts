import { AssistantIdSchema } from "@louver/contracts/user/assistant";
import {
  AuthSecretSchema,
  passwordLength,
} from "@louver/contracts/user/credentials";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { Actor } from "@louver/server/actor";
import { Audit, events } from "@louver/server/audit";
import { Secrets } from "@louver/server/secrets";
import { createAuthMiddleware } from "better-auth/api";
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
import { betterAuthDatabase } from "./adapter.ts";
import { oauthPlugins } from "./oauth.ts";

export const basePath = "/louver/auth";
export const clientIpHeader = "x-louver-client-ip";

export interface AuthConfig {
  /** The address of the app in the browser, for example `https://flags.example.com`. It starts with `https://`, except on `localhost`. Louver rejects requests from other origins. */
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

const CodeExchange = Schema.Struct({
  body: Schema.Struct({
    code: Schema.String,
    grant_type: Schema.Literal("authorization_code"),
  }),
  path: Schema.Literal("/oauth2/token"),
});

const isCodeExchange = Schema.is(CodeExchange);
const checkSecret = Schema.decodeUnknownEffect(AuthSecretSchema);

/** Better Auth with the database and the logs of Louver. */
export const betterAuthFor = Effect.fnUntraced(function* ({
  baseUrl,
  secret,
}: AuthConfig) {
  yield* secret.pipe(checkSecret, Effect.orDie);

  const db = yield* Database;
  const audit = yield* Audit;

  const { accessTokens, oauthConsents, oauthRefreshTokens, oauthAccessTokens } =
    yield* AuthTables;

  const { origin } = new URL(baseUrl);
  const { hash } = yield* Secrets;
  const run = yield* FiberSet.makeRuntime();
  const runPromise = yield* FiberSet.makeRuntimePromise();

  const signOutClients = (userId: string) =>
    Effect.forEach(
      [accessTokens, oauthAccessTokens, oauthRefreshTokens, oauthConsents],
      (table) =>
        db.delete(table).where(eq(table.userId, UserIdSchema.make(userId))),
      { concurrency: 1, discard: true }
    );

  const recordConnection = Effect.fnUntraced(function* ({
    body: { code },
  }: typeof CodeExchange.Type) {
    const codeHash = yield* hash(code);
    const assistantId = AssistantIdSchema.make(codeHash);

    const [connected] = yield* db
      .select({ userId: oauthAccessTokens.userId })
      .from(oauthAccessTokens)
      .where(eq(oauthAccessTokens.authorizationCodeId, assistantId))
      .limit(1);

    if (connected !== undefined) {
      const userId = UserIdSchema.make(connected.userId);

      yield* audit
        .record(events["assistant.connected"].make({ assistantId, userId }))
        .pipe(Effect.provideService(Actor, userId));
    }
  });

  const auth = betterAuth({
    basePath,
    advanced: {
      cookiePrefix: "louver",
      ipAddress: { ipAddressHeaders: [clientIpHeader] },
    },
    baseURL: origin,
    database: yield* betterAuthDatabase,
    emailAndPassword: {
      disableSignUp: true,
      enabled: true,
      maxPasswordLength: passwordLength.maximum,
      minPasswordLength: passwordLength.minimum,
      onPasswordReset: ({ user }) => runPromise(signOutClients(user.id)),
      revokeSessionsOnPasswordReset: true,
    },
    hooks: {
      after: createAuthMiddleware((request) =>
        isCodeExchange(request)
          ? runPromise(recordConnection(request))
          : Promise.resolve()
      ),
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
    plugins: yield* oauthPlugins(origin),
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
