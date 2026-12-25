import * as I18n from "@louver/i18n/i18n";
import type { Translator as I18nTranslator } from "@louver/i18n/translator";

import { de } from "./texts/de.ts";
import { en } from "./texts/en.ts";

/** The texts of the dashboard. A component reads them with `reads: { i18n: Texts }` and `html.reads.i18n.text("signIn.title")`. */
export const {
  LanguageSchema,
  Message: TextsMessage,
  PreferencesSchema,
  preferencesOf,
  Provider: Texts,
} = I18n.make({
  cookies: { language: "louver.language", timeZone: "louver.time-zone" },
  source: { language: "en", texts: en },
  translations: { de },
});

export type Translator = I18nTranslator<typeof en, typeof LanguageSchema.Type>;
