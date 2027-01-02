import { cookiePrefixOf } from "@louver/contracts/server-address";
import { passwordLength } from "@louver/contracts/user/credentials";
import { UserIdSchema } from "@louver/contracts/user/user";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Secrets } from "@louver/server/secrets";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthSecret } from "#auth/auth-secret.ts";
import type { AuthTables } from "#auth/auth-tables.ts";

import { isCodeSignIn, requireNewCode } from "./code-sign-in.ts";
import { consentPath, lacksLimits } from "./consent.ts";
import { betterAuthDatabase } from "./database/adapter.ts";
import { FollowUps, needsFollowUp } from "./follow-ups.ts";
import { betterAuthPasswords } from "./passwords.ts";
import { betterAuthPlugins } from "./plugins/plugins.ts";
import { inRequest, requestRunner, separateRunner } from "./request-context.ts";
import { sessionTransactions } from "./session-transaction.ts";
import { startTurn } from "./turns.ts";

export const basePath = "/louver/auth";
export const clientIpHeader = "x-louver-client-ip";

export interface AuthConfig {
  /** The address of the app in the browser, for example `https://flags.example.com`. It starts with `https://`, except on `localhost`. Louver rejects requests from other origins. */
  readonly baseUrl: string;
  /** The request header that contains the IP address of the client, for example `cf-connecting-ip`. Your proxy must set it on every request, to one address. Without this option, Louver uses the address of the connection. Cloudflare Workers do not have that address, so set the header there. Louver allows three sign-ins in ten seconds for each address. */
  readonly clientIpHeader?: string;
}

const passwordSignIn = "/sign-in/email";

const logLevels = {
  debug: "Debug",
  error: "Error",
  info: "Info",
  warn: "Warn",
} as const;

const reasonsOfRefusal = new Map<unknown, string>([
  ["Invalid password", "Wrong password"],
  [
    "User not found",
    "Nobody has this email, or the person has not set a password yet",
  ],
]);

const withoutInput = Str.replace(
  /^(?<problem>Invalid \w+): .*$/su,
  "$<problem>"
);

/** Better Auth with the database and the logs of Louver. */
export const betterAuthFor = Effect.fnUntraced(function* ({
  baseUrl,
}: AuthConfig) {
  const { value: secret } = yield* AuthSecret;
  const { passwordChanged, run: followUp } = yield* FollowUps;
  const { origin } = new URL(baseUrl);
  const secrets = yield* Secrets;
  const { begin, end } = yield* sessionTransactions;

  const { checkChange, checkSignIn, recordLink, ...password } =
    yield* betterAuthPasswords(baseUrl);

  const run = yield* FiberSet.makeRuntime();

  const runPromise = yield* requestRunner<
    AuthTables | LouverDatabase | Secrets
  >();

  const runSeparately = yield* separateRunner<
    AuthTables | LouverDatabase | Secrets
  >();

  const auth = betterAuth({
    basePath,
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
              ? checkChange(request)
              : Promise.resolve(),
        },
      },
      session: {
        create: {
          after: ({ id }, request) =>
            request?.path === passwordSignIn
              ? checkSignIn("sessions", id)
              : Promise.resolve(),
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
              ? recordLink(verification, request)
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
          : runPromise(startTurn(request).pipe(Effect.andThen(begin(request))))
      ),
      after: createAuthMiddleware((request) =>
        end(
          isAPIError(request.context.returned),
          needsFollowUp(request) ? followUp(request) : Effect.void
        ).pipe(runSeparately)
      ),
    },
    logger: {
      level: "warn",
      log: (level, message, ...details) => {
        const reason = reasonsOfRefusal.get(message);

        if (reason !== undefined) {
          Effect.logWarning(reason).pipe(inRequest, run);
        }

        if (level === "warn") {
          return;
        }

        Effect.logWithLevel(logLevels[level])(
          Predicate.isString(message)
            ? withoutInput(message)
            : "Better Auth failed",
          ...Arr.flatMap(Arr.prepend(details, message), (detail) =>
            Predicate.isError(detail) ? [Cause.die(detail)] : []
          )
        ).pipe(inRequest, run);
      },
    },
    onAPIError: { throw: true },
    plugins: yield* betterAuthPlugins(baseUrl),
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
      disableCleanup: true,
      storeIdentifier: {
        hash: (identifier) => runPromise(secrets.hash(identifier)),
      },
    },
  });

  yield* Effect.promise(() => auth.$context);

  return auth;
});
