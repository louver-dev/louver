import type { Translation } from "@louver/i18n/i18n";

import type { projectsTextsEn } from "./en.ts";

/** The texts for creating a project. */
export const projectsTextsDe: Translation<typeof projectsTextsEn> = {
  createProject: {
    forbidden: "Nur Owner können ein Projekt anlegen.",
    key: "Schlüssel",
    keyHint: "später nicht mehr änderbar",
    keyInvalid:
      "Erlaubt sind Buchstaben, Ziffern, Punkte, Unterstriche und Bindestriche. Am Anfang steht ein Buchstabe oder eine Ziffer.",
    keyMissing: "Gib einen Schlüssel ein.",
    keyTaken: "Ein anderes Projekt hat diesen Schlüssel schon.",
    lead: "Ein Projekt enthält die Flags einer Anwendung, mit einem Stand je Umgebung.",
    name: "Name",
    nameMissing: "Gib einen Namen ein.",
    none: "Noch kein Projekt",
    submit: "Projekt anlegen",
    title: "Lege dein erstes Projekt an",
    unavailable: "Louver antwortet nicht. Versuch es gleich noch einmal.",
    waiting: "Bitte einen Owner, dich in ein Projekt aufzunehmen.",
  },
};
