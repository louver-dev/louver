import { areaTexts } from "#dashboard/texts/i18n.ts";

import { limitsTextsDe } from "./de.ts";
import { limitsTextsEn } from "./en.ts";

/** The texts for what an assistant or a token can do. */
export const limitsTexts = areaTexts({
  source: limitsTextsEn,
  translations: { de: limitsTextsDe },
});
