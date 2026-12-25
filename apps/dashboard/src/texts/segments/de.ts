import type { Translation } from "@louver/i18n/i18n";

import type { segmentsTextsEn } from "./en.ts";

/** The texts of the segments of a project. */
export const segmentsTextsDe: Translation<typeof segmentsTextsEn> = {
  segments: {
    items:
      "Alle Segmente mit Name, Schlüssel und Größe\nWer dazugehört, je Umgebung\nWelche Flags ein Segment nutzen\nVerlauf jeder Änderung",
    lead: "Gruppen von Personen, die du in Regeln wiederverwendest.",
    title: "Segmente",
  },
};
