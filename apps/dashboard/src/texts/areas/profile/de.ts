import type { Translation } from "@louver/i18n/i18n";

import type { profileTextsEn } from "./en.ts";

/** The texts of the page about the signed-in person. */
export const profileTextsDe: Translation<typeof profileTextsEn> = {
  changePassword: {
    assistants_one: "Ein Assistent wird getrennt.",
    assistants_other: "{{count}} Assistenten werden getrennt.",
    changed: "Passwort geändert.",
    current: "Aktuelles Passwort",
    currentMissing: "Gib dein aktuelles Passwort ein.",
    currentWrong: "Das ist nicht dein aktuelles Passwort.",
    everything:
      "Alle deine Assistenten werden getrennt und alle deine Tokens gelöscht.",
    nextMissing: "Gib ein neues Passwort ein.",
    question: "Passwort ändern?",
    submit: "Passwort ändern",
    tokens_one: "Ein Token wird gelöscht.",
    tokens_other: "{{count}} Tokens werden gelöscht.",
  },
  dark: "Dunkel",
  light: "Hell",
  nameLead: "Dein Name steht im Verlauf und im Protokoll.",
  nameSaved: "Name gespeichert.",
  nameTitle: "Name und Anmeldung",
  passwordLead:
    "Ein neues Passwort meldet dich in anderen Browsern ab, trennt alle Assistenten und löscht deine Tokens.",
  passwordTitle: "Passwort",
  saveName: "Name speichern",
  signOutLead: "Beendet die Sitzung in diesem Browser.",
  system: "System",
  themeTitle: "Darstellung",
  title: "Profil",
};
