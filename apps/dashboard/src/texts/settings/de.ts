import type { Translation } from "@louver/i18n/i18n";

import type { settingsTextsEn } from "./en.ts";

/** The texts of the settings of a project. */
export const settingsTextsDe: Translation<typeof settingsTextsEn> = {
  settings: {
    items:
      "Umgebungen anlegen, umbenennen und auf Admins beschränken\nSDK-Keys je Umgebung\nMitglieder und ihre Rolle: lesen, bearbeiten, verwalten\nProjekt umbenennen oder löschen",
    lead: "Alles, was dieses Projekt betrifft.",
    title: "Einstellungen",
  },
};
