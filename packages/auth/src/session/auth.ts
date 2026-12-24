import { Unauthorized } from "@louver/contracts/user/unauthorized";
import { UserSchema } from "@louver/contracts/user/user";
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

import { AuthTables } from "../auth-tables.ts";
import { PasswordLinks } from "../user/password-links.ts";
import type { AuthConfig } from "./better-auth.ts";
import { basePath, betterAuthFor, clientIpHeader } from "./better-auth.ts";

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

const maxBodySize = ByteSize.fromInputUnsafe("64 KiB");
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
>()("@louver/auth/session/auth") {
  static readonly layer = (config: AuthConfig) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const auth = yield* betterAuthFor(config);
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

              const response = yield* Effect.promise(() => auth.handler(read));

              return HttpServerResponse.fromWeb(response);
            },
            Effect.provideService(HttpIncomingMessage.MaxBodySize, maxBodySize),
            Effect.catch(HttpServerRespondable.toResponse)
          ),
        };
      })
    ).pipe(Layer.provide(PasswordLinks.layer), Layer.provide(AuthTables.layer));
}

/** The routes for sign-in, sign-out, passwords, and sessions, under `/louver/auth`. */
export const AuthRoutes = Auth.pipe(
  Effect.map(({ handle }) => {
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
  }),
  Layer.unwrap
);
