import type { Translation } from "@louver/i18n/i18n";

import type { auditLogTextsEn } from "./en.ts";

/** The texts of the audit log. */
export const auditLogTextsDe: Translation<typeof auditLogTextsEn> = {
  auditLog: {
    items:
      "Änderungen an Flags, Segmenten und Umgebungen\nNeue und gelöschte SDK-Keys\nVerbundene und getrennte Assistenten\nFilter nach Person, Umgebung und Art",
    lead: "Wer hat wann was geändert.",
    title: "Protokoll",
  },
};
