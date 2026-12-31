import type { Translation } from "@louver/i18n/i18n";

import type { peopleTextsEn } from "./en.ts";

/** The texts for a field in which somebody picks a person. */
export const peopleTextsDe: Translation<typeof peopleTextsEn> = {
  choose: "Person auswählen",
  count_one: "{{count}} Person",
  count_other: "{{count}} Personen",
  countOf_one: "{{shown}} von {{count}} Person",
  countOf_other: "{{shown}} von {{count}} Personen",
  mostShown:
    "Die Liste endet nach {{rows}} Personen. Die übrigen findest du mit der Suche.",
  noHits: "„{{query}}“ steht in keinem Namen.",
  noHitsInEmail: "„{{query}}“ steht in keinem Namen und in keiner E-Mail.",
  none: "Es gibt niemanden zum Auswählen.",
  search: "Personen suchen",
};
