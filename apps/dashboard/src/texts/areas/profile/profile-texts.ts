import { areaTexts } from "#dashboard/texts/i18n.ts";

import { profileTextsDe } from "./de.ts";
import { profileTextsEn } from "./en.ts";

/** The texts of the page about the signed-in person. */
export const profileTexts = areaTexts({
  source: profileTextsEn,
  translations: { de: profileTextsDe },
});
