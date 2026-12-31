import { languageCookie } from "@louver/contracts/user/language";
import * as I18n from "@louver/i18n/i18n";
import type { Translator as I18nTranslator } from "@louver/i18n/translator";

import { de } from "./de.ts";
import { en } from "./en.ts";

/** The cookies that keep the language and the time zone of a visitor. */
export const preferenceCookies = {
  language: languageCookie,
  timeZone: "time-zone",
} as const;

/** The texts of the dashboard. A component reads them with `reads: { i18n: Texts }` and `html.reads.i18n.text("signIn.title")`. */
export const {
  areaTexts,
  LanguageSchema,
  Message: TextsMessage,
  PreferencesSchema,
  preferencesOf,
  Provider: Texts,
  translator,
} = I18n.make({
  cookies: preferenceCookies,
  source: { language: "en", texts: en },
  translations: { de },
});

export type Translator = I18nTranslator<typeof en, typeof LanguageSchema.Type>;
