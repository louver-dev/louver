import { areaTexts } from "#dashboard/texts/i18n.ts";

import { segmentsTextsDe } from "./de.ts";
import { segmentsTextsEn } from "./en.ts";

/** The texts of the segments of a project. */
export const segmentsTexts = areaTexts({
  source: segmentsTextsEn,
  translations: { de: segmentsTextsDe },
});
