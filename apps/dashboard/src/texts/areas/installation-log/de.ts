import type { Translation } from "@louver/i18n/i18n";

import type { installationLogTextsEn } from "./en.ts";

/** The German texts about the audit log of the whole installation. */
export const installationLogTextsDe: Translation<
  typeof installationLogTextsEn
> = {
  entryTimes: {
    choices: {
      "30 days": "30 Tage",
      "90 days": "90 Tage",
      "180 days": "180 Tage",
      "365 days": "1 Jahr",
      "730 days": "2 Jahre",
      "1825 days": "5 Jahre",
      forever: "Für immer",
    },
    lead: "Das gilt für die ganze Installation, also auch für die Protokolle aller Projekte. Einmal am Tag löscht Louver, was älter ist. Der Verlauf jedes Flags bleibt.",
    old_zero: "Gerade ist kein Eintrag älter.",
    old_one:
      "Gerade ist {{count}} Eintrag älter. Beim nächsten täglichen Aufräumen löscht Louver ihn, und niemand kann ihn zurückholen. Bis dahin kannst du ihn noch behalten, wenn du für beide „Für immer“ wählst.",
    old_other:
      "Gerade sind {{count}} Einträge älter. Beim nächsten täglichen Aufräumen löscht Louver sie, und niemand kann sie zurückholen. Bis dahin kannst du sie noch behalten, wenn du für beide „Für immer“ wählst.",
    others: "Alle anderen Einträge",
    save: "Speichern",
    signIns: "Anmeldungen",
    title: "Wie lange Einträge bleiben",
  },
  scope: {
    installation: "Alles",
    label: "Änderungen von",
    project: "Dieses Projekt",
  },
};
