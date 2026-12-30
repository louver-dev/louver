import { cookiePrefixOf } from "@louver/contracts/server-address";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Headers from "effect/http/Headers";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { ThemeSchema, themeCookie } from "#dashboard/components/theme/theme.ts";
import { preferenceCookies, preferencesOf } from "#dashboard/texts/i18n.ts";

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

/**
 * The language, the time zone and the theme of a visitor. `save` keeps one of them in a cookie for a
 * year, and `read` finds them for a request. `appUrl` is the address of the dashboard, if it has only
 * one.
 */
export const preferencesAt = (appUrl: string | undefined) => {
  const prefix =
    appUrl === undefined ? "louver." : `${cookiePrefixOf(appUrl)}.`;

  const read = (request: HttpServerRequest.HttpServerRequest) => {
    const cookies = Record.mapKeys(
      Record.filter(request.cookies, (_value, name) =>
        Str.startsWith(prefix)(name)
      ),
      Str.slice(prefix.length)
    );

    return {
      ...preferencesOf({
        acceptLanguage: Headers.get(request.headers, "accept-language").pipe(
          Option.getOrElse(() => "")
        ),
        cookies,
      }),
      theme: Record.get(cookies, themeCookie).pipe(
        Option.filter(Schema.is(ThemeSchema)),
        Option.getOrElse(() => "system" as const)
      ),
    };
  };

  const save = Effect.gen(function* () {
    const { headers } = yield* HttpServerRequest.HttpServerRequest;

    const { name, value } =
      yield* HttpServerRequest.schemaBodyJson(PreferenceSchema);

    return yield* HttpServerResponse.empty().pipe(
      HttpServerResponse.setCookie(`${prefix}${name}`, value, {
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

  return { read, save };
};
