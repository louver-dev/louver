import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Headers from "effect/http/Headers";
import * as HttpBody from "effect/http/HttpBody";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import { answerLimit } from "#dashboard/api/answer-limit.ts";
import { asChange } from "#dashboard/api/server-error-news.ts";
import { reportingClient } from "#dashboard/api/server-errors.ts";
import { Refusal, SessionNews } from "#dashboard/api/session-news.ts";
import { ShownUser, headersFor } from "#dashboard/api/shown-user.ts";
import { Rejected } from "#dashboard/domain/session/rejected.ts";
import { ServerBroken } from "#dashboard/domain/session/server-broken.ts";
import { TooManyAttempts } from "#dashboard/domain/session/too-many-attempts.ts";
import { Unreachable } from "#dashboard/domain/session/unreachable.ts";

/** Why a call failed. `Unauthorized` says that the session is over, except for a sign-in. A wrong code from an authenticator app is `Rejected`. */
export const AuthFailure = Schema.Union([
  Rejected,
  ServerBroken,
  TooManyAttempts,
  Unauthorized,
  Unreachable,
]);

const isFailure = Schema.is(AuthFailure);

const failureOf = (
  cause:
    | HttpClientError.HttpClientError
    | Schema.SchemaError
    | typeof AuthFailure.Type
) => {
  if (isFailure(cause)) {
    return cause;
  }

  return Predicate.isTagged(cause, "HttpClientError") &&
    Predicate.isTagged(cause.reason, "TransportError")
    ? new Unreachable()
    : new ServerBroken();
};

const usualWaitSeconds = 10;

const waitOf = ({ headers }: HttpClientResponse.HttpClientResponse) =>
  Headers.get(headers, "x-retry-after").pipe(
    Option.flatMap(Num.parse),
    Option.getOrElse(() => usualWaitSeconds)
  );

const RefusalSchema = Schema.Struct({
  code: Schema.Literals([
    "ACCOUNT_TEMPORARILY_LOCKED",
    "BACKUP_CODES_NOT_ENABLED",
    "INVALID_BACKUP_CODE",
    "INVALID_CODE",
    "INVALID_TWO_FACTOR_COOKIE",
    "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE",
    "TOTP_ALREADY_ENABLED",
    "TOTP_NOT_ENABLED",
    "TWO_FACTOR_NOT_ENABLED",
  ]),
});

const rejectionOf = ({ code }: typeof RefusalSchema.Type) =>
  ({
    ACCOUNT_TEMPORARILY_LOCKED: new Rejected({ reason: "locked" }),
    BACKUP_CODES_NOT_ENABLED: new Rejected({ reason: "changed" }),
    INVALID_BACKUP_CODE: new Rejected({}),
    INVALID_CODE: new Rejected({}),
    INVALID_TWO_FACTOR_COOKIE: new Rejected({ reason: "sign-in-over" }),
    TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: new Rejected({
      reason: "sign-in-over",
    }),
    TOTP_ALREADY_ENABLED: new Rejected({ reason: "changed" }),
    TOTP_NOT_ENABLED: new Rejected({ reason: "changed" }),
    TWO_FACTOR_NOT_ENABLED: new Rejected({ reason: "changed" }),
  })[code];

const checkStatus = (response: HttpClientResponse.HttpClientResponse) =>
  HttpClientResponse.matchStatus(response, {
    [HttpStatus.fromLiteral("BadRequest")]: () => Effect.fail(new Rejected({})),
    [HttpStatus.fromLiteral("NotFound")]: () => Effect.fail(new Rejected({})),
    [HttpStatus.fromLiteral("TooManyRequests")]: () =>
      Effect.fail(new TooManyAttempts({ seconds: waitOf(response) })),
    [HttpStatus.fromLiteral("Unauthorized")]: () =>
      Effect.fail(new Unauthorized()),
    orElse: HttpClientResponse.filterStatusOk,
  });

const requireSuccess = (response: HttpClientResponse.HttpClientResponse) =>
  checkStatus(response).pipe(
    Effect.tapError(() =>
      HttpClientResponse.schemaBodyJson(RefusalSchema)(response).pipe(
        Effect.option,
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.void,
            onSome: Fn.flow(rejectionOf, Effect.fail),
          })
        )
      )
    )
  );

/** Calls the server at `/louver/auth`, for everything about a session that needs a cookie. */
export class AuthClient extends Context.Service<
  AuthClient,
  {
    readonly get: <A>(
      path: string,
      options: {
        readonly query?: Readonly<Record<string, string>>;
        readonly success: Schema.Decoder<A>;
      }
    ) => Effect.Effect<A, typeof AuthFailure.Type>;

    readonly post: <A>(
      path: string,
      options: {
        readonly body: Schema.Json;
        readonly success: Schema.Decoder<A>;
      }
    ) => Effect.Effect<A, typeof AuthFailure.Type>;
  }
>()("@louver/dashboard/api/services/auth-client/AuthClient") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const client = yield* reportingClient;
      const { report } = yield* SessionNews;
      const shownUser = yield* ShownUser;

      const call = Effect.fnUntraced(function* <A>(
        request: HttpClientRequest.HttpClientRequest,
        success: Schema.Decoder<A>
      ) {
        const user = yield* Ref.get(shownUser);

        return yield* request.pipe(
          HttpClientRequest.prependUrl("/louver/auth"),
          HttpClientRequest.setHeaders(headersFor(user)),
          client.execute,
          Effect.flatMap(requireSuccess),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(success)),
          Effect.mapError(failureOf),
          Effect.timeoutOrElse({
            duration: answerLimit,
            orElse: () => Effect.fail(new Unreachable()),
          }),
          Effect.tapErrorTag("Unauthorized", () =>
            Option.isSome(user) ? report(Refusal.Session()) : Effect.void
          )
        );
      });

      return {
        get: (path, { query = {}, success }) =>
          call(
            HttpClientRequest.get(
              `${path}?${new URLSearchParams(query).toString()}`
            ),
            success
          ),
        post: (path, { body, success }) =>
          call(
            HttpClientRequest.post(path, { body: HttpBody.jsonUnsafe(body) }),
            success
          ).pipe(asChange),
      };
    })
  );
}
