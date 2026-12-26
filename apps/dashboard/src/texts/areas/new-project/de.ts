import type { Translation } from "@louver/i18n/i18n";

import type { newProjectTextsEn } from "./en.ts";

/** The texts for creating a project. */
export const newProjectTextsDe: Translation<typeof newProjectTextsEn> = {
  environments: "Umgebungen für den Anfang",
  environmentsHint:
    "Jede hat einen eigenen Stand für jedes Flag. Du kannst sie später ergänzen und umbenennen.",
  first: "Lege dein erstes Projekt an",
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
  nameTooLong: "Höchstens 100 Zeichen.",
  submit: "Projekt anlegen",
  title: "Neues Projekt",
  unavailable:
    "Louver hat nicht geantwortet. Vielleicht hat es trotzdem geklappt. Sieh nach, bevor du es noch einmal versuchst.",
};
