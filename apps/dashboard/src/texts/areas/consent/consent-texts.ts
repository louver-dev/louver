import { areaTexts } from "#dashboard/texts/i18n.ts";

import { consentTextsDe } from "./de.ts";
import { consentTextsEn } from "./en.ts";

/** The texts of the page that asks whether an assistant may act for a person. */
export const consentTexts = areaTexts({
  source: consentTextsEn,
  translations: { de: consentTextsDe },
});
