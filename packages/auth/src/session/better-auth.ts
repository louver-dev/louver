import { cookiePrefixOf } from "@louver/contracts/server-address";
import {
  AuthSecretSchema,
  passwordLength,
} from "@louver/contracts/user/credentials";
import { UserIdSchema } from "@louver/contracts/user/user";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Secrets } from "@louver/server/secrets";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import type { AuthTables } from "#auth/auth-tables.ts";

import { betterAuthDatabase } from "./adapter.ts";
import { isCodeSignIn, requireNewCode } from "./code-sign-in.ts";
import { consentPath, lacksLimits } from "./consent.ts";
import { FollowUps, needsFollowUp } from "./follow-ups.ts";
import { oauthPlugins } from "./oauth.ts";
import { betterAuthPasswords } from "./passwords.ts";
import { inRequest, requestRunner } from "./request-context.ts";
import { signInPlugins } from "./sign-ins.ts";
import { endTurn, startTurn } from "./turns.ts";

export const basePath = "/louver/auth";
export const clientIpHeader = "x-louver-client-ip";

export interface AuthConfig {
  /** The address of the app in the browser, for example `https://flags.example.com`. It starts with `https://`, except on `localhost`. Louver rejects requests from other origins. */
  readonly baseUrl: string;
  /** The request header that contains the IP address of the client, for example `cf-connecting-ip`. Your proxy must set it on every request, to one address. Without this option, Louver uses the address of the connection. Cloudflare Workers do not have that address, so set the header there. Louver allows three sign-ins in ten seconds for each address. */
  readonly clientIpHeader?: string;
  /** Signs the session cookies. It must have at least 32 random characters, or the app does not start. A new secret signs out all users, and the codes from their authenticator apps stop working. */
  readonly secret: Redacted.Redacted;
}

const passwordSignIn = "/sign-in/email";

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

  const { checkSwap, passwordChanged, run: followUp } = yield* FollowUps;
  const { hostname, origin } = new URL(baseUrl);
  const secrets = yield* Secrets;

  const { checkChange, checkSignIn, recordLink, ...password } =
    yield* betterAuthPasswords;

  const run = yield* FiberSet.makeRuntime();

  const runPromise = yield* requestRunner<
    AuthTables | LouverDatabase | Secrets
  >();

  const plugins: BetterAuthPlugin[] = [
    ...(yield* signInPlugins(hostname)),
    ...(yield* oauthPlugins(origin)),
  ];

  const auth = betterAuth({
    basePath,
    plugins,
    advanced: {
      cookiePrefix: cookiePrefixOf(baseUrl),
      ipAddress: { ipAddressHeaders: [clientIpHeader] },
    },
    baseURL: origin,
    database: yield* betterAuthDatabase,
    databaseHooks: {
      account: {
        update: {
          before: (_account, request) =>
            request?.path === "/change-password"
              ? checkChange()
              : Promise.resolve(),
        },
      },
      session: {
        create: {
          after: ({ id }, request) =>
            request?.path === passwordSignIn
              ? checkSignIn("sessions", id)
              : runPromise(checkSwap(id, request)),
          before: (session, request) =>
            isCodeSignIn(request)
              ? runPromise(
                  requireNewCode(request, UserIdSchema.make(session.userId))
                )
              : Promise.resolve(),
        },
      },
      verification: {
        create: {
          after: ({ id }, request) =>
            request?.path === passwordSignIn
              ? checkSignIn("verifications", id)
              : Promise.resolve(),
        },
        delete: {
          before: (verification, request) =>
            request?.path === "/reset-password"
              ? recordLink(verification)
              : Promise.resolve(),
        },
      },
    },
    emailAndPassword: {
      password,
      disableSignUp: true,
      enabled: true,
      maxPasswordLength: passwordLength.maximum,
      minPasswordLength: passwordLength.minimum,
      onPasswordReset: ({ user }) =>
        runPromise(passwordChanged(UserIdSchema.make(user.id))),
      revokeSessionsOnPasswordReset: true,
    },
    hooks: {
      before: createAuthMiddleware((request) =>
        request.path === consentPath && lacksLimits(request)
          ? Promise.reject(new APIError("BAD_REQUEST"))
          : runPromise(startTurn(request))
      ),
      after: createAuthMiddleware((request) =>
        (needsFollowUp(request) ? followUp(request) : Effect.void).pipe(
          Effect.ensuring(endTurn(request)),
          runPromise
        )
      ),
    },
    logger: {
      level: "error",
      log: (level, message, ...details) => {
        Effect.logWithLevel(logLevels[level])(
          message,
          ...Arr.flatMap(details, (detail) =>
            Predicate.isError(detail) ? [Cause.die(detail)] : []
          )
        ).pipe(inRequest, run);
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
      storeIdentifier: {
        hash: (identifier) => runPromise(secrets.hash(identifier)),
      },
    },
  });

  yield* Effect.promise(() => auth.$context);

  return auth;
});
