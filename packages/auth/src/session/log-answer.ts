import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

const firstRefusal = HttpStatus.fromLiteral("BadRequest");

const OAuthError = Schema.Literals([
  "account_selection_required",
  "consent_required",
  "interaction_required",
  "invalid_client",
  "invalid_dpop_proof",
  "invalid_grant",
  "invalid_redirect",
  "invalid_redirect_uri",
  "invalid_request",
  "invalid_request_uri",
  "invalid_scope",
  "invalid_signature",
  "invalid_target",
  "invalid_token",
  "login_required",
  "not_found",
  "request_not_supported",
  "request_uri_not_supported",
  "server_error",
  "temporarily_unavailable",
  "unauthorized_client",
  "unsupported_grant_type",
  "unsupported_response_type",
  "unsupported_token_type",
]);

const decodeRefusedAddress = Schema.decodeUnknownOption(
  Schema.Tuple([Schema.Literal("error"), OAuthError])
);

const decodeRefusal = Schema.decodeOption(
  Schema.fromJsonString(
    Schema.Struct({
      code: Schema.optionalKey(
        Schema.String.check(Schema.isPattern(/^[A-Z][A-Z_]{1,63}$/u))
      ),
      error: Schema.optionalKey(OAuthError),
    })
  )
);

const decodeNextPage = Schema.decodeOption(
  Schema.fromJsonString(Schema.Struct({ url: Schema.String }))
);

const errorFor = (address: string) =>
  Option.fromNullishOr(URL.parse(address)).pipe(
    Option.flatMap(({ hash, search }) =>
      Arr.findLast(
        [
          ...new URLSearchParams(search),
          ...new URLSearchParams(Str.slice(1)(hash)),
        ],
        ([name]) => name === "code" || name === "error"
      )
    ),
    Option.flatMap(decodeRefusedAddress),
    Option.map(([, error]) => error)
  );

const failureIn = Effect.fnUntraced(function* (path: string, answer: Response) {
  const isRefused = answer.status >= firstRefusal;

  if (!isRefused && !Str.startsWith("/oauth2/")(path)) {
    return Option.none();
  }

  const text = yield* Effect.promise(() => answer.clone().text());

  return isRefused
    ? Option.flatMapNullishOr(
        decodeRefusal(text),
        ({ code, error }) => code ?? error
      )
    : Option.fromNullishOr(answer.headers.get("location")).pipe(
        Option.orElse(() => Option.map(decodeNextPage(text), ({ url }) => url)),
        Option.flatMap(errorFor)
      );
});

/**
 * Logs why Better Auth refused a request, and who sent it.
 *
 * @param path - The path of the endpoint. Under `/oauth2/`, a refusal can be a redirect that tells the assistant why.
 * @param answer - The answer of Better Auth. Its body stays readable.
 * @param signedIn - Who was signed in before, if the request says so. Somebody else can sign in, so a sign-in does not log them.
 */
export const logAnswer = Effect.fnUntraced(function* (
  path: string,
  answer: Response,
  signedIn: Option.Option<typeof UserSchema.Type>
) {
  const failure = yield* failureIn(path, answer);
  const sender = Option.filter(signedIn, () => path !== "/sign-in/email");
  const isRefused = answer.status >= firstRefusal || Option.isSome(failure);

  if (!isRefused && Option.isNone(sender)) {
    return;
  }

  const log = isRefused
    ? Effect.logWarning("Better Auth refused the request")
    : Effect.logInfo("Better Auth answered");

  const user = Option.map(sender, Struct.pick(["id", "name"]));

  yield* log.pipe(
    Effect.annotateLogs(Record.getSomes({ failure })),
    Effect.annotateLogs(Record.getSomes({ user }))
  );
});
