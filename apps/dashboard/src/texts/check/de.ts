import type { Translation } from "@louver/i18n/i18n";

import type { checkTextsEn } from "./en.ts";

/** The texts for the question what a flag serves to one person, and why. */
export const checkTextsDe: Translation<typeof checkTextsEn> = {
  check: {
    decides: "Entscheidet",
    failed: "Gerade kommt keine Antwort. Versuch es gleich noch einmal.",
    gets: "Das bekommt <key>{{key}}</key>:",
    key: "Schlüssel",
    lead: "Gib ein, was deine App schickt, mehrere Werte mit Komma. Was du nicht weißt, bleibt leer.",
    missing: "Gib den Schlüssel für {{kind}} ein.",
    missingUser: "Gib einen Schlüssel ein, zum Beispiel die ID einer Person.",
    reason: {
      fallthrough: "Keine Regel passt.",
      missingKind:
        "Die Verteilung braucht einen Schlüssel für {{kind}}. Ohne ihn gilt die Variante für ein Flag, das aus ist.",
      off: "Das Flag ist aus, deshalb bekommen das alle.",
      passedOver:
        "Regel {{place}} zählt nicht, denn sie braucht einen Schlüssel für {{kind}}.",
      place:
        "Der Schlüssel bestimmt den Platz in der Verteilung, deshalb bleibt die Antwort gleich.",
      plain: "Das bekommen alle, denn es gibt keine Regeln.",
      plainDivided: "Es gibt keine Regeln, nur die Verteilung für alle.",
      rule: "Regel {{place}} passt: <conditions>{{conditions}}</conditions>.",
      ruleForAll: "Regel {{place}} passt immer.",
      target: "Für <key>{{key}}</key> gibt es eine Ausnahme.",
      undecided: "Keine Regel entscheidet.",
    },
    savedOnly:
      "Das ist der gespeicherte Stand. Dein Entwurf zählt noch nicht mit.",
    segmentsFailed:
      "Die Merkmale aus den Segmenten laden nicht. Die Antwort stimmt trotzdem für das, was du eingibst.",
    submit: "Prüfen",
    title: "Warum sieht jemand das?",
  },
};
