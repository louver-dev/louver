import type { Translation } from "@louver/i18n/i18n";

import type { limitsTextsEn } from "./en.ts";

/** The texts for what an assistant or a token can do. */
export const limitsTextsDe: Translation<typeof limitsTextsEn> = {
  access: "Zugriff",
  allProjects: "Alle Projekte",
  allProjectsHint: "Auch die, die später dazukommen.",
  chosen_one: "Ein Projekt gewählt",
  chosen_other: "{{count}} Projekte gewählt",
  chosen_zero: "Kein Projekt gewählt",
  change: "Ändern, was {{name}} darf",
  full: "Lesen und ändern",
  fullHint: "Darf alles, was du darfst, auch löschen.",
  fullHintChosen:
    "Darf in den gewählten Projekten, was du dort darfst, auch löschen.",
  hiddenProjects_one: "Ein gewähltes Projekt kannst du im Moment nicht sehen.",
  hiddenProjects_other:
    "{{count}} gewählte Projekte kannst du im Moment nicht sehen.",
  noProject: "Wähle mindestens ein Projekt.",
  projects: "Projekte",
  projectsFailed: "Deine Projekte konnten nicht geladen werden.",
  projectCount_one: "ein Projekt",
  projectCount_other: "{{count}} Projekte",
  projectCount_zero: "kein Projekt",
  readOnly: "Nur lesen",
  readOnlyHint: "Sieht, was du siehst, und ändert nichts.",
  save: "Speichern",
  someProjects: "einzelne Projekte",
  tooEarly:
    "Louver prüft noch, welche Projekte du siehst. Versuche es gleich noch einmal.",
};
