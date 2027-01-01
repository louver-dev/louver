import { areaTexts } from "#dashboard/texts/i18n.ts";

import { unseenTextsDe } from "./de.ts";
import { unseenTextsEn } from "./en.ts";

/** The texts of the messages in the corner of the window. */
export const unseenTexts = areaTexts({
  source: unseenTextsEn,
  translations: { de: unseenTextsDe },
});
