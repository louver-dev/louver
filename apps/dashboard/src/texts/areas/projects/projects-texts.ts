import { areaTexts } from "#dashboard/texts/i18n.ts";

import { projectsTextsDe } from "./de.ts";
import { projectsTextsEn } from "./en.ts";

/** The texts for a list in which somebody picks a project. */
export const projectsTexts = areaTexts({
  source: projectsTextsEn,
  translations: { de: projectsTextsDe },
});
