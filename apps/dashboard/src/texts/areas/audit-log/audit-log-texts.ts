import { areaTexts } from "#dashboard/texts/i18n.ts";

import { auditLogTextsDe } from "./de.ts";
import { auditLogTextsEn } from "./en.ts";

/** The texts of the audit log. */
export const auditLogTexts = areaTexts({
  source: auditLogTextsEn,
  translations: { de: auditLogTextsDe },
});
