import * as Schema from "effect/Schema";

/** A language in which Louver writes mails. */
export const LanguageSchema = Schema.Literals(["de", "en"]);

/** The end of the name of the cookie with the language that a person picked in the dashboard. The start is `cookiePrefixOf`. */
export const languageCookie = "language";
