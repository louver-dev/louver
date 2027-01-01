import { areaTexts } from "#dashboard/texts/i18n.ts";

import { mailsTextsDe } from "./de.ts";
import { mailsTextsEn } from "./en.ts";

/** The texts of the page about the mails that Louver sends. */
export const mailsTexts = areaTexts({
  source: mailsTextsEn,
  translations: { de: mailsTextsDe },
});
