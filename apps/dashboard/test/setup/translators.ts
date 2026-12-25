import * as I18n from "@louver/i18n/i18n";

import { de } from "../../src/texts/de.ts";
import { en } from "../../src/texts/en.ts";

const { translator } = I18n.make({
  cookies: { language: "language", timeZone: "time-zone" },
  source: { language: "en", texts: en },
  translations: { de },
});

export const english = translator({ language: "en", timeZone: "UTC" });
export const german = translator({ language: "de", timeZone: "UTC" });
