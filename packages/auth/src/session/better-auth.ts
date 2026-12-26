import { cookiePrefixOf } from "@louver/contracts/server-address";
import {
  AuthSecretSchema,
  passwordLength,
} from "@louver/contracts/user/credentials";
import type { UserId } from "@louver/contracts/user/user";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import type { LouverDatabase } from "@louver/db/louver-database";
import { Secrets } from "@louver/server/secrets";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth/minimal";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import type { AuthTables } from "../auth-tables.ts";
import { AccessTokens } from "../user/access-tokens.ts";
import { Connections } from "../user/connections.ts";
import { betterAuthDatabase } from "./adapter.ts";
import { cleanUp } from "./clean-up.ts";
import { Agreed, codeIn, consentPath, lacksLimits } from "./consent.ts";
import { oauthPlugins } from "./oauth.ts";

export const basePath = "/louver/auth";
export const clientIpHeader = "x-louver-client-ip";

export interface AuthConfig {
  /** The address of the app in the browser, for example `https://flags.example.com`. It starts with `https://`, except on `localhost`. Louver rejects requests from other origins. */
  readonly baseUrl: string;
  /** The request header that contains the IP address of the client, for example `cf-connecting-ip`. Your proxy must set it on every request, to one address. Without this option, Louver uses the address of the connection. Cloudflare Workers do not have that address, so set the header there. Louver allows three sign-ins in ten seconds for each address. */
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

const TokensSent = Schema.Struct({
  body: Schema.Struct({
    code: Schema.optionalKey(Schema.String),
    grant_type: Schema.String,
  }),
  context: Schema.Struct({
    returned: Schema.Struct({ access_token: Schema.String }),
  }),
  path: Schema.Literal("/oauth2/token"),
});

const PasswordChanged = Schema.Struct({
  context: Schema.Struct({
    returned: Schema.Struct({ user: Schema.Struct({ id: UserIdSchema }) }),
  }),
  path: Schema.Literal("/change-password"),
});

const Handled = Schema.Union([Agreed, PasswordChanged, TokensSent]);
const isHandled = Schema.is(Handled);
const checkSecret = Schema.decodeUnknownEffect(AuthSecretSchema);

/** Better Auth with the database and the logs of Louver. */
export const betterAuthFor = Effect.fnUntraced(function* ({
  baseUrl,
  secret,
}: AuthConfig) {
  yield* secret.pipe(checkSecret, Effect.orDie);

  const db = yield* Database;
  const accessTokens = yield* AccessTokens;
  const connections = yield* Connections;
  const { origin } = new URL(baseUrl);
  const { hash } = yield* Secrets;
  const run = yield* FiberSet.makeRuntime();

  const runPromise = yield* FiberSet.makeRuntimePromise<
    AuthTables | LouverDatabase
  >();

  const signOutClients = (userId: UserId) =>
    db.transaction(
      Effect.andThen(
        connections.end({ userId }),
        accessTokens.deleteAll(userId)
      )
    );

  const afterRequest = Effect.fnUntraced(function* (
    request: typeof Handled.Type
  ) {
    if (request.path === "/change-password") {
      return yield* signOutClients(request.context.returned.user.id);
    }

    if (request.path === consentPath) {
      const { body, context } = request;

      return yield* Option.match(codeIn(context.returned.url), {
        onNone: () => Effect.void,
        onSome: (code) =>
          connections.agree({
            code,
            clientId:
              new URLSearchParams(body.oauth_query).get("client_id") ?? "",
            limits: body.limits,
            userId: context.session.user.id,
          }),
      });
    }

    const { code, grant_type: grantType } = request.body;

    if (grantType === "authorization_code" && code !== undefined) {
      yield* connections.start(code);
    }

    return yield* cleanUp;
  });

  const auth = betterAuth({
    basePath,
    advanced: {
      cookiePrefix: cookiePrefixOf(baseUrl),
      ipAddress: { ipAddressHeaders: [clientIpHeader] },
    },
    baseURL: origin,
    database: yield* betterAuthDatabase,
    emailAndPassword: {
      disableSignUp: true,
      enabled: true,
      maxPasswordLength: passwordLength.maximum,
      minPasswordLength: passwordLength.minimum,
      onPasswordReset: ({ user }) =>
        runPromise(signOutClients(UserIdSchema.make(user.id))),
      revokeSessionsOnPasswordReset: true,
    },
    hooks: {
      before: createAuthMiddleware((request) =>
        request.path === consentPath && lacksLimits(request)
          ? Promise.reject(new APIError("BAD_REQUEST"))
          : Promise.resolve()
      ),
      after: createAuthMiddleware((request) =>
        isHandled(request)
          ? runPromise(afterRequest(request))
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
