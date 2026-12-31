import { areaTexts } from "#dashboard/texts/i18n.ts";

import { peopleTextsDe } from "./de.ts";
import { peopleTextsEn } from "./en.ts";

/** The texts for a field in which somebody picks a person. */
export const peopleTexts = areaTexts({
  source: peopleTextsEn,
  translations: { de: peopleTextsDe },
});
