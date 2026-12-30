import { areaTexts } from "#dashboard/texts/i18n.ts";

import { signInCodeTextsDe } from "./de.ts";
import { signInCodeTextsEn } from "./en.ts";

/** The texts about the code that a sign-in with two-factor authentication asks for. */
export const signInCodeTexts = areaTexts({
  source: signInCodeTextsEn,
  translations: { de: signInCodeTextsDe },
});
