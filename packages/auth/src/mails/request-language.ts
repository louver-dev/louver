import { cookiePrefixOf } from "@louver/contracts/server-address";
import {
  LanguageSchema,
  languageCookie,
} from "@louver/contracts/user/language";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Cookies from "effect/http/Cookies";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

/** A request that can say which language its sender speaks. */
export interface LocalizedRequest {
  readonly headers?: Headers | undefined;
}

const codeLength = 2;

const decode = Schema.decodeUnknownOption(LanguageSchema);

/**
 * Finds the language for the mails that a request causes. It is the one that the person picked in the
 * dashboard, or the first one in `Accept-Language` that Louver speaks, or English. `baseUrl` is the
 * address of the app in the browser.
 */
export const requestLanguage = (baseUrl: string) => {
  const cookie = `${cookiePrefixOf(baseUrl)}.${languageCookie}`;

  return (request?: LocalizedRequest) => {
    const header = (name: string) => request?.headers?.get(name) ?? "";

    const { [cookie]: picked } = Cookies.parseHeader(header("cookie"));

    return decode(picked).pipe(
      Option.orElse(() =>
        Fn.pipe(
          Str.split(header("accept-language"), ","),
          Arr.findFirst(Fn.flow(Str.trim, Str.slice(0, codeLength), decode))
        )
      ),
      Option.getOrElse(() => "en" as const)
    );
  };
};
