import { passwordLength } from "@louver/contracts/credentials";
import { Unauthorized } from "@louver/contracts/unauthorized";
import { UserIdSchema, UserSchema } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { betterAuth } from "better-auth/minimal";
import { eq } from "drizzle-orm";
import * as ByteSize from "effect/ByteSize";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as EffectHeaders from "effect/http/Headers";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerRespondable from "effect/http/HttpServerRespondable";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as RedactedType from "effect/Redacted";
import * as Schema from "effect/Schema";

import { makeBetterAuthDatabase } from "#auth/adapter/adapter.ts";
import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";

const basePath = "/louver/auth";
const clientIpHeader = "x-louver-client-ip";

export interface AuthConfig {
  /** The address of the app in the browser, for example `https://flags.example.com`. Louver rejects requests from other origins. */
  readonly baseUrl: string;
  /** The request header that contains the IP address of the client, for example `cf-connecting-ip`. Your proxy must set it on every request. Without this option, Louver uses the address of the connection. Cloudflare Workers do not have that address, so set the header there. Louver allows three sign-ins in ten seconds for each address. */
  readonly clientIpHeader?: string;
  /** Signs the session cookies. It must have at least 32 random characters, or the app does not start. A new secret signs out all users. */
  readonly secret: RedactedType.Redacted;
}

const logLevels = {
  debug: "Debug",
  error: "Error",
  info: "Info",
  warn: "Warn",
} as const;

const checkSecret = Schema.decodeUnknownEffect(
  Schema.Redacted(Schema.String.check(Schema.isMinLength(32)))
);

const makeBetterAuth = Effect.fnUntraced(function* ({
  baseUrl,
  secret,
}: AuthConfig) {
  yield* Effect.orDie(checkSecret(secret));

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
    database: yield* makeBetterAuthDatabase,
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
            ...details.flatMap((detail) =>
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
    secret: RedactedType.value(secret),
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

const makeReadRequest = Effect.fnUntraced(function* ({
  baseUrl,
  clientIpHeader: headerOfProxy,
}: AuthConfig) {
  const warnOnce = yield* Effect.cached(
    Effect.logWarning(
      "A request has no client address, so all clients share one limit for sign-ins. Set CLIENT_IP_HEADER to a header that your proxy sends"
    )
  );

  return Effect.fnUntraced(function* (
    request: HttpServerRequest.HttpServerRequest,
    path: string
  ) {
    const { headers, method, url } = yield* HttpServerRequest.toWeb(request);
    const { search } = new URL(url);

    const clientIp =
      headerOfProxy === undefined
        ? request.remoteAddress
        : EffectHeaders.get(request.headers, headerOfProxy);

    const forwarded = new Headers(headers);
    forwarded.delete(clientIpHeader);

    if (Option.isSome(clientIp)) {
      forwarded.set(clientIpHeader, clientIp.value);
    } else {
      yield* warnOnce;
    }

    return new Request(new URL(`${basePath}${path}${search}`, baseUrl), {
      body: method === "POST" ? yield* request.arrayBuffer : null,
      headers: forwarded,
      method,
    });
  });
});

const isFromElsewhere = (
  { headers }: Pick<HttpServerRequest.HttpServerRequest, "headers">,
  { baseUrl }: AuthConfig
) => {
  const { origin } = new URL(baseUrl);

  return (headers["origin"] ?? origin) !== origin;
};

const decodeUser = Schema.decodeUnknownEffect(UserSchema);

/** Signs users in and finds the user of a request. */
export class Auth extends Context.Service<
  Auth,
  {
    readonly authenticate: (
      headers: EffectHeaders.Headers
    ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
    /** Runs the Better Auth endpoint at `path`, for example `/sign-in/email`. The path in the URL of the request has no effect. */
    readonly handle: (
      path: string
    ) => Effect.Effect<
      HttpServerResponse.HttpServerResponse,
      never,
      HttpServerRequest.HttpServerRequest
    >;
  }
>()("@louver/auth/auth") {
  static readonly layer = (config: AuthConfig) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const auth = yield* makeBetterAuth(config);
        const readRequest = yield* makeReadRequest(config);

        return {
          authenticate: Effect.fn("Auth.authenticate")(function* (headers) {
            if (isFromElsewhere({ headers }, config)) {
              return yield* new Unauthorized();
            }

            const session = yield* Effect.promise(() =>
              auth.api.getSession({
                headers: new Headers({ cookie: headers["cookie"] ?? "" }),
                query: { disableRefresh: true },
              })
            );

            return session === null
              ? yield* new Unauthorized()
              : yield* Effect.orDie(decodeUser(session.user));
          }),

          handle: Effect.fn("Auth.handle")(
            function* (path) {
              const request = yield* HttpServerRequest.HttpServerRequest;

              if (isFromElsewhere(request, config)) {
                return HttpServerResponse.empty({
                  status: HttpStatus.fromLiteral("Forbidden"),
                });
              }

              const read = yield* readRequest(request, path);

              return HttpServerResponse.fromWeb(
                yield* Effect.promise(() => auth.handler(read))
              );
            },
            Effect.provideService(
              HttpIncomingMessage.MaxBodySize,
              ByteSize.kibibytes(64)
            ),
            Effect.catch(HttpServerRespondable.toResponse)
          ),
        };
      })
    ).pipe(Layer.provide(PasswordLinks.layer), Layer.provide(AuthTables.layer));
}

/** The routes for sign-in, sign-out, passwords, and sessions, under `/louver/auth`. */
export const AuthRoutes = Layer.unwrap(
  Effect.map(Auth, ({ handle }) => {
    const add = (method: "GET" | "POST", path: string) =>
      HttpRouter.add(method, `${basePath}${path}`, handle(path));

    return Layer.mergeAll(
      add("GET", "/get-session"),
      add("GET", "/list-sessions"),
      add("POST", "/change-password"),
      add("POST", "/reset-password"),
      add("POST", "/revoke-other-sessions"),
      add("POST", "/revoke-session"),
      add("POST", "/sign-in/email"),
      add("POST", "/sign-out")
    );
  })
);
