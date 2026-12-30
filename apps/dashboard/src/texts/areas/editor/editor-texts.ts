import { areaTexts } from "#dashboard/texts/i18n.ts";

import { editorTextsDe } from "./de.ts";
import { editorTextsEn } from "./en.ts";

/** The texts of the editor for the rules of a flag, and of the draft that comes from it. */
export const editorTexts = areaTexts({
  source: editorTextsEn,
  translations: { de: editorTextsDe },
});
