import { expectedUserHeader } from "@louver/contracts/user/expected-user";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserSchema } from "@louver/contracts/user/user";
import { Secrets } from "@louver/server/secrets";
import * as ByteSize from "effect/ByteSize";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as EffectHeaders from "effect/http/Headers";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerRespondable from "effect/http/HttpServerRespondable";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";

import type { AuthConfig } from "./better-auth.ts";
import { basePath, betterAuthFor, clientIpHeader } from "./better-auth.ts";
import { queryFor } from "./consent.ts";
import { FollowUps } from "./follow-ups/follow-ups.ts";
import { logAnswer } from "./log-answer.ts";
import { resourceMetadataPath } from "./plugins/oauth.ts";
import { callBetterAuth } from "./request-context.ts";

type Path = `/${string}`;

const pathnameOf = (path: Path) =>
  Str.startsWith(path, "/.well-known/")
    ? path
    : (`${basePath}${path}` as const);

const makeReadRequest = Effect.fnUntraced(function* ({
  baseUrl,
  clientIpHeader: headerOfProxy,
}: AuthConfig) {
  const warnOnce = yield* Effect.cached(
    Effect.logWarning(
      "A request has no client address, or several, so all such clients share one limit for sign-ins. Set CLIENT_IP_HEADER to a header in which your proxy sends one address"
    )
  );

  return Effect.fnUntraced(function* (
    request: HttpServerRequest.HttpServerRequest,
    path: Path
  ) {
    const { headers, method, url } = yield* HttpServerRequest.toWeb(request);
    const { search } = new URL(url);

    const clientIp = Option.filter(
      headerOfProxy === undefined
        ? request.remoteAddress
        : EffectHeaders.get(request.headers, headerOfProxy),
      (address) => !Str.includes(",")(address)
    );

    const forwarded = new Headers(headers);

    forwarded.delete(clientIpHeader);

    if (Option.isSome(clientIp)) {
      forwarded.set(clientIpHeader, clientIp.value);
    } else {
      yield* warnOnce;
    }

    const address = new URL(pathnameOf(path), baseUrl);

    address.search = queryFor(path, search);

    return new Request(address, {
      ...(method === "POST" && { body: yield* request.arrayBuffer }),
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

const serverMetadataPath = `/.well-known/oauth-authorization-server${basePath}`;

const pathsWithoutCookies = new Set<string>([
  "/oauth2/introspect",
  "/oauth2/revoke",
  "/oauth2/token",
  resourceMetadataPath,
  serverMetadataPath,
]);

const maxBodySize = ByteSize.fromInputUnsafe("64 KiB");
const decodeUser = Schema.decodeUnknownEffect(UserSchema);

/** Signs users in and finds the user of a request. */
export class Auth extends Context.Service<
  Auth,
  {
    /** Finds who is signed in. It fails if the headers name somebody else in `expectedUserHeader`. */
    readonly authenticate: (
      headers: EffectHeaders.Headers
    ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
    /** The address of the document that tells an assistant where to sign in. */
    readonly resourceMetadataUrl: string;
    /** Runs the Better Auth endpoint at `path`, for example `/sign-in/email`. The path in the URL of the request has no effect. The answer is 401 if the request names somebody else in `expectedUserHeader`. A sign-in ends the session that the browser had before. */
    readonly handle: (
      path: Path
    ) => Effect.Effect<
      HttpServerResponse.HttpServerResponse,
      never,
      HttpServerRequest.HttpServerRequest
    >;
  }
>()("@louver/auth/session/auth") {
  static readonly layer = (config: AuthConfig) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const auth = yield* betterAuthFor(config);
        const readRequest = yield* makeReadRequest(config);

        const authenticate = Effect.fn("Auth.authenticate")(function* (
          headers: EffectHeaders.Headers
        ) {
          if (isFromElsewhere({ headers }, config)) {
            return yield* new Unauthorized();
          }

          const session = yield* callBetterAuth(() =>
            auth.api.getSession({
              headers: new Headers({ cookie: headers["cookie"] ?? "" }),
              query: { disableRefresh: true },
            })
          );

          const expected = headers[expectedUserHeader] ?? session?.user.id;

          return session === null || session.user.id !== expected
            ? yield* new Unauthorized()
            : yield* Effect.orDie(decodeUser(session.user));
        });

        const endSession = ({ cookie = "" }: EffectHeaders.Headers) =>
          callBetterAuth(() =>
            auth.api.signOut({ headers: new Headers({ cookie }) })
          );

        return {
          authenticate,
          resourceMetadataUrl: new URL(resourceMetadataPath, config.baseUrl)
            .href,

          handle: Effect.fn("Auth.handle")(
            function* (path) {
              const request = yield* HttpServerRequest.HttpServerRequest;

              const hasCookies = !pathsWithoutCookies.has(path);

              if (hasCookies && isFromElsewhere(request, config)) {
                return HttpServerResponse.empty({
                  status: HttpStatus.fromLiteral("Forbidden"),
                });
              }

              const signedIn = yield* Effect.when(
                authenticate(request.headers),
                Effect.succeed(
                  hasCookies && expectedUserHeader in request.headers
                )
              );

              const read = yield* readRequest(request, path);

              const response = yield* callBetterAuth(() => auth.handler(read));

              yield* logAnswer(path, response, signedIn);

              if (path === "/sign-in/email" && response.ok) {
                yield* endSession(request.headers);
              }

              return HttpServerResponse.fromWeb(response);
            },
            Effect.provideService(HttpIncomingMessage.MaxBodySize, maxBodySize),
            Effect.catchTag("Unauthorized", () =>
              Effect.succeed(
                HttpServerResponse.empty({
                  status: HttpStatus.fromLiteral("Unauthorized"),
                })
              )
            ),
            Effect.catch(HttpServerRespondable.toResponse)
          ),
        };
      })
    ).pipe(
      Layer.provide(FollowUps.layer),
      Layer.provide([AuthTables.layer, Secrets.layer])
    );
}

/** The routes for sign-in, sign-out, passwords, codes from an authenticator app, sessions, and OAuth, under `/louver/auth`. Two documents under `/.well-known` describe OAuth to assistants. */
export const AuthRoutes = Auth.pipe(
  Effect.map(({ handle }) => {
    const add = (method: "GET" | "POST", path: Path) =>
      HttpRouter.add(method, pathnameOf(path), handle(path));

    return Layer.mergeAll(
      add("GET", "/error"),
      add("GET", "/get-session"),
      add("GET", "/list-sessions"),
      add("GET", "/oauth2/authorize"),
      add("GET", "/oauth2/public-client"),
      add("GET", resourceMetadataPath),
      add("GET", serverMetadataPath),
      add("POST", "/change-password"),
      add("POST", "/oauth2/consent"),
      add("POST", "/oauth2/introspect"),
      add("POST", "/oauth2/revoke"),
      add("POST", "/oauth2/token"),
      add("POST", "/request-password-link"),
      add("POST", "/reset-password"),
      add("POST", "/revoke-other-sessions"),
      add("POST", "/revoke-session"),
      add("POST", "/sign-in/email"),
      add("POST", "/sign-out"),
      add("POST", "/two-factor/disable"),
      add("POST", "/two-factor/enable"),
      add("POST", "/two-factor/generate-backup-codes"),
      add("POST", "/two-factor/verify-backup-code"),
      add("POST", "/two-factor/verify-totp")
    );
  }),
  Layer.unwrap
);
