import { areaTexts } from "#dashboard/texts/i18n.ts";

import { settingsTextsDe } from "./de.ts";
import { settingsTextsEn } from "./en.ts";

/** The texts of the settings of a project. */
export const settingsTexts = areaTexts({
  source: settingsTextsEn,
  translations: { de: settingsTextsDe },
});
