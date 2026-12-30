import { areaTexts } from "#dashboard/texts/i18n.ts";

import { newProjectTextsDe } from "./de.ts";
import { newProjectTextsEn } from "./en.ts";

/** The texts for creating a project. */
export const newProjectTexts = areaTexts({
  source: newProjectTextsEn,
  translations: { de: newProjectTextsDe },
});
