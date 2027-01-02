import { areaTexts } from "#dashboard/texts/i18n.ts";

import { installationLogTextsDe } from "./de.ts";
import { installationLogTextsEn } from "./en.ts";

/** The texts about the audit log of the whole installation. */
export const installationLogTexts = areaTexts({
  source: installationLogTextsEn,
  translations: { de: installationLogTextsDe },
});
