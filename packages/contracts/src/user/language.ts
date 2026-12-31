import * as Schema from "effect/Schema";

/** A language in which Louver writes mails. */
export const LanguageSchema = Schema.Literals(["de", "en"]);
