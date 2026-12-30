import type { Translator } from "#dashboard/texts/i18n.ts";

/** The texts of a `CopyLine`. */
export const copyTexts = (i18n: Translator) => ({
  copied: i18n.text("copy.copied"),
  copy: i18n.text("copy.copy"),
  failed: i18n.text("copy.failed"),
});
