import { areaTexts } from "#dashboard/texts/i18n.ts";

import { contextKeysTextsDe } from "./de.ts";
import { contextKeysTextsEn } from "./en.ts";

/** The texts of the page that deletes a key from all flags and segments. */
export const contextKeysTexts = areaTexts({
  source: contextKeysTextsEn,
  translations: { de: contextKeysTextsDe },
});
