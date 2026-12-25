import type { Translation } from "@louver/i18n/i18n";

import type { usersTextsEn } from "./en.ts";

/** The texts for the people who can sign in. */
export const usersTextsDe: Translation<typeof usersTextsEn> = {
  users: {
    items:
      "Neue Nutzer über einen Link einladen\nLink für ein neues Passwort erstellen\nAndere zu Ownern machen\nNutzer entfernen",
    lead: "Alle, die sich bei dieser Installation anmelden können. Diese Seite sehen nur Owner.",
    title: "Nutzer",
  },
};
