import { areaTexts } from "#dashboard/texts/i18n.ts";

import { assistantsTextsDe } from "./de.ts";
import { assistantsTextsEn } from "./en.ts";

/** The texts for what acts for a person without the password: assistants and tokens. */
export const assistantsTexts = areaTexts({
  source: assistantsTextsEn,
  translations: { de: assistantsTextsDe },
});
