import type { Translation } from "@louver/i18n/i18n";

import type { configTextsEn } from "./en.ts";

/** The words for the rules of a flag and for changes to them. */
export const configTextsDe: Translation<typeof configTextsEn> = {
  change: {
    addedRule: "Neue Regel an Stelle {{place}}",
    addedTargets: "Neu in den Ausnahmen",
    changedConditions: "Regel {{place}}: für wen sie gilt",
    changedServe: "Regel {{place}}: was sie liefert",
    changedTargets: "Ausnahmen geändert",
    firstKinds:
      "Passt weiter oben auch eine Ausnahme für {{kinds}}, entscheidet diese.",
    movedRule: "Regel {{before}} an Stelle {{after}} verschoben",
    offVariant: "Wenn das Flag aus ist, bekommen alle",
    removedRule: "Regel {{place}} entfernt",
    removedTargets: "Nicht mehr in den Ausnahmen",
    reorderedRules: "Neue Reihenfolge der Regeln, mit den alten Nummern",
    reorderedTargets: "Neue Reihenfolge der Ausnahmen",
    switchedOff: "Flag ausgeschaltet",
    switchedOn: "Flag eingeschaltet",
  },
  condition: {
    and: "und",
    more_one: "{{count}} weiterer",
    more_other: "{{count}} weitere",
    segment: "Segment",
  },
  operator: {
    contains: { is: "enthält", not: "enthält nicht" },
    endsWith: { is: "endet auf", not: "endet nicht auf" },
    exists: { is: "ist bekannt", not: "ist nicht bekannt" },
    greaterThan: { is: "ist größer als", not: "ist nicht größer als" },
    greaterThanOrEqual: { is: "ist mindestens", not: "ist nicht mindestens" },
    in: { is: "ist", not: "ist nicht" },
    lessThan: { is: "ist kleiner als", not: "ist nicht kleiner als" },
    lessThanOrEqual: { is: "ist höchstens", not: "ist nicht höchstens" },
    startsWith: { is: "beginnt mit", not: "beginnt nicht mit" },
  },
  rule: {
    byKind: "{{shares}}, verteilt nach {{kind}}",
    everyone: "Alle: {{serve}}",
    sentence: "{{conditions}}: {{serve}}",
    target: "{{keys}}: {{variant}}",
  },
};
