import type { Translation } from "@louver/i18n/i18n";

import type { flagTextsEn } from "./en.ts";

/** The texts of the flag list, the search for a flag and the form for a new one. */
export const flagTextsDe: Translation<typeof flagTextsEn> = {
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
    caption: "Flags in {{environment}}",
    captionGrouped: "Flags in {{environment}}, gruppiert nach Stand",
    changedBy: "{{time}}, {{person}}",
    column: {
      changed: "Geändert",
      maintainer: "Verantwortlich",
      name: "Name",
      share: "Verteilung",
      tag: "Thema",
    },
    count_one: "{{count}} Flag",
    count_other: "{{count}} Flags",
    environment: "Umgebung",
    exceptions: "einzelne Ausnahmen",
    group: "Nach Stand gruppieren",
    noEnvironment: {
      lead: "Ein Flag hat in jeder Umgebung einen eigenen Stand, zum Beispiel in Staging und Produktion.",
      open: "Zu den Einstellungen",
      title: "Noch keine Umgebung",
    },
    none: {
      lead: "Ein Flag schaltet einen Teil deiner App an und aus, ohne neue Version.",
      title: "Noch kein Flag",
    },
    rules_one: "{{count}} Regel",
    rules_other: "{{count}} Regeln",
    sortable: "Sortierbar",
    state: {
      new: "Nicht eingerichtet",
      off: "Aus",
      on: "An für alle",
      partial: "Teilweise an",
    },
    title: "Flags",
    variant: {
      off: "Aus",
      on: "An",
    },
  },
  people: {
    unknown: "Unbekannte Person",
  },
};
