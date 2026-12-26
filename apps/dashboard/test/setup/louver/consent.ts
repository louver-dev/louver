import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

const client = {
  client_id: "https://assistant.example/client.json",
  client_name: "Claude Code",
};

/** The part after the `?` of a request that the server signed. */
export const signedQuery = `${new URLSearchParams({
  client_id: client.client_id,
  code_challenge: "a",
  redirect_uri: "http://127.0.0.1:33418/callback",
  scope: "mcp offline_access",
}).toString()}&sig=a`;

/** A request that the server cannot answer. */
export const brokenQuery = `${signedQuery}roken`;

/** Where the assistant waits for the answer of the user. Its code says what the user allowed. */
export const callback = {
  allowed: ({ projects, readOnly }: AccessLimits) =>
    `http://127.0.0.1:33418/callback?code=${Arr.join([readOnly ? "read" : "full", ...(projects === "all" ? ["all"] : projects)], "_")}`,
  refused: "http://127.0.0.1:33418/callback?error=access_denied",
};

const isAnswer = Schema.is(
  Schema.Union([
    Schema.Struct({
      accept: Schema.Literal(true),
      limits: AccessLimitsSchema,
      oauth_query: Schema.Literal(signedQuery),
    }),
    Schema.Struct({
      accept: Schema.Literal(false),
      oauth_query: Schema.Literal(signedQuery),
    }),
  ])
);

const isBroken = Schema.is(
  Schema.Struct({ oauth_query: Schema.Literal(brokenQuery) })
);

/** An answer that has only a status. */
export const empty = (name: Parameters<typeof HttpStatus.fromLiteral>[0]) =>
  HttpServerResponse.empty({ status: HttpStatus.fromLiteral(name) });

/** The routes that say who asks for access, and that take the answer for `signedQuery`. */
export const consentRoutes = (isSignedIn: Effect.Effect<boolean>) => {
  const whenSignedIn = <E, R>(
    answer: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>
  ) =>
    Effect.flatMap(isSignedIn, (isAllowed) =>
      isAllowed ? answer : Effect.succeed(empty("Unauthorized"))
    ).pipe(Effect.orDie);

  return Layer.mergeAll(
    HttpRouter.add(
      "GET",
      "/louver/auth/oauth2/public-client",
      whenSignedIn(HttpServerResponse.json(client))
    ),
    HttpRouter.add(
      "POST",
      "/louver/auth/oauth2/consent",
      whenSignedIn(
        HttpServerRequest.HttpServerRequest.pipe(
          Effect.flatMap(({ json }) => json),
          Effect.flatMap((answer) => {
            if (isBroken(answer)) {
              return Effect.succeed(empty("InternalServerError"));
            }

            return isAnswer(answer)
              ? HttpServerResponse.json({
                  redirect: true,
                  url: answer.accept
                    ? callback.allowed(answer.limits)
                    : callback.refused,
                })
              : Effect.succeed(empty("BadRequest"));
          })
        )
      )
    )
  );
};
