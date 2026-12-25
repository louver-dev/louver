import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { themeCookie } from "../components/theme/theme.ts";
import { preferenceCookies } from "../texts/i18n.ts";

const maxAge = Duration.fromInputUnsafe("365 days");
const maxLength = 64;

const PreferenceSchema = Schema.Struct({
  name: Schema.Literals([
    preferenceCookies.language,
    preferenceCookies.timeZone,
    themeCookie,
  ]),
  value: Schema.String.check(Schema.isMaxLength(maxLength)),
});

/** Keeps the language, the time zone or the theme of a visitor in a cookie for a year. */
export const savePreference = Effect.gen(function* () {
  const { headers } = yield* HttpServerRequest.HttpServerRequest;

  const { name, value } =
    yield* HttpServerRequest.schemaBodyJson(PreferenceSchema);

  return yield* HttpServerResponse.empty().pipe(
    HttpServerResponse.setCookie(name, value, {
      maxAge,
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: Headers.get(headers, "origin").pipe(
        Option.exists(Str.startsWith("https:"))
      ),
    })
  );
}).pipe(
  Effect.orElseSucceed(() =>
    HttpServerResponse.empty({ status: HttpStatus.fromLiteral("BadRequest") })
  )
);
