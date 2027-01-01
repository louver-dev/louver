import type { Translation } from "@louver/i18n/i18n";

import type { projectsTextsEn } from "./en.ts";

/** The texts for a list in which somebody picks a project. */
export const projectsTextsDe: Translation<typeof projectsTextsEn> = {
  choose: "Projekt auswählen",
  count_one: "{{count}} Projekt",
  count_other: "{{count}} Projekte",
  countOf_one: "{{shown}} von {{count}} Projekt",
  countOf_other: "{{shown}} von {{count}} Projekten",
  mostShown:
    "Die Liste endet nach {{rows}} Projekten. Die übrigen findest du mit der Suche.",
  noHits: "„{{query}}“ steht in keinem Namen und keinem Schlüssel.",
  none: "Es gibt kein Projekt zum Auswählen.",
  opening: "„{{project}}“ wird geöffnet …",
  search: "Projekte suchen",
};
