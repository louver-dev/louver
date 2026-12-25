import type { Translation } from "@louver/i18n/i18n";

import type { en } from "./en.ts";

/** The texts of the flag list, the search for a flag and the form for a new one. */
export const de: Translation<typeof en> = {
  connection: {
    lost: "Verbindung unterbrochen. Louver verbindet sich neu, bis dahin kann die Seite veraltet sein.",
  },
  createFlag: {
    cancel: "Abbrechen",
    forbidden:
      "Du kannst dieses Projekt nur lesen. Bitte einen Admin um eine höhere Rolle.",
    invalid: "Louver hat diese Werte nicht angenommen.",
    key: "Schlüssel",
    keyHint: "später nicht mehr änderbar",
    keyInvalid:
      "Erlaubt sind Buchstaben, Ziffern, Punkte, Unterstriche und Bindestriche.",
    keyMissing: "Gib einen Schlüssel ein.",
    keyTaken: "Ein anderes Flag hat diesen Schlüssel schon.",
    name: "Name",
    nameMissing: "Gib einen Namen ein.",
    open: "Neues Flag",
    submit: "Flag anlegen",
  },
  flags: {
    title: "Flags",
  },
};
