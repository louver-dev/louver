import type { EmailSchema } from "@louver/contracts/user/user";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { Rejected } from "../../domain/session/rejected.ts";
import { TooManyAttempts } from "../../domain/session/too-many-attempts.ts";

const usualWaitSeconds = 10;
const SignedIn = Schema.Struct({ url: Schema.optional(Schema.String) });

const waitOf = ({ headers }: HttpClientResponse.HttpClientResponse) =>
  Headers.get(headers, "x-retry-after").pipe(
    Option.flatMap(Num.parse),
    Option.getOrElse(() => usualWaitSeconds)
  );

const requireSuccess = (response: HttpClientResponse.HttpClientResponse) =>
  HttpClientResponse.matchStatus(response, {
    [HttpStatus.fromLiteral("BadRequest")]: () => Effect.fail(new Rejected()),
    [HttpStatus.fromLiteral("Unauthorized")]: () => Effect.fail(new Rejected()),
    [HttpStatus.fromLiteral("TooManyRequests")]: () =>
      Effect.fail(new TooManyAttempts({ seconds: waitOf(response) })),
    orElse: HttpClientResponse.filterStatusOk,
  });

type RequestError =
  | HttpClientError.HttpClientError
  | Rejected
  | TooManyAttempts;

/** Signs in and out at `/louver/auth`. The browser keeps the session in a cookie that scripts cannot read. */
export class Session extends Context.Service<
  Session,
  {
    /** Moves the end of the session. Without it, the user has to sign in again after a week. */
    readonly extend: Effect.Effect<void, RequestError>;

    readonly setPassword: (input: {
      readonly password: Redacted.Redacted;
      readonly token: Redacted.Redacted;
    }) => Effect.Effect<void, RequestError>;

    /** Returns the address to open next if an assistant sent the user here. `search` is the search part of the page address. */
    readonly signIn: (input: {
      readonly email: typeof EmailSchema.Type;
      readonly password: Redacted.Redacted;
      readonly search: string;
    }) => Effect.Effect<
      Option.Option<string>,
      RequestError | Schema.SchemaError
    >;

    readonly signOut: Effect.Effect<void, RequestError>;
  }
>()("@louver/dashboard/session/services/session") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const client = (yield* HttpClient.HttpClient).pipe(
        HttpClient.mapRequest(HttpClientRequest.prependUrl("/louver/auth")),
        HttpClient.transformResponse(Effect.flatMap(requireSuccess))
      );

      const post = (path: string, body: Schema.Json) =>
        client.post(path, { body: HttpBody.jsonUnsafe(body) });

      return {
        extend: client.get("/get-session").pipe(Effect.asVoid),

        setPassword: ({ password, token }) =>
          post("/reset-password", {
            newPassword: Redacted.value(password),
            token: Redacted.value(token),
          }).pipe(Effect.asVoid),

        signIn: ({ email, password, search }) =>
          post("/sign-in/email", {
            email,
            password: Redacted.value(password),
            ...(new URLSearchParams(search).has("sig") && {
              oauth_query: Str.slice(search, 1),
            }),
          }).pipe(
            Effect.flatMap(HttpClientResponse.schemaBodyJson(SignedIn)),
            Effect.map(({ url }) => Option.fromUndefinedOr(url))
          ),

        signOut: post("/sign-out", {}).pipe(Effect.asVoid),
      };
    })
  );
}
