import { areaTexts } from "#dashboard/texts/i18n.ts";

import { unseenTextsDe } from "./de.ts";
import { unseenTextsEn } from "./en.ts";

/** The texts about a secret that nobody saw. */
export const unseenTexts = areaTexts({
  source: unseenTextsEn,
  translations: { de: unseenTextsDe },
});
