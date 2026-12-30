import { areaTexts } from "#dashboard/texts/i18n.ts";

import { usersTextsDe } from "./de.ts";
import { usersTextsEn } from "./en.ts";

/** The texts for the people who can sign in. */
export const usersTexts = areaTexts({
  source: usersTextsEn,
  translations: { de: usersTextsDe },
});
