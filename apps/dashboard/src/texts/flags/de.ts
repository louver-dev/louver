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
    beyond_one:
      "{{count}} weiterer Treffer für „{{query}}“ außerhalb der Filter.",
    beyond_other:
      "{{count}} weitere Treffer für „{{query}}“ außerhalb der Filter.",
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
    countOf_one: "{{shown}} von {{count}} Flag",
    countOf_other: "{{shown}} von {{count}} Flags",
    environment: "Umgebung",
    exceptions: "einzelne Ausnahmen",
    filter: {
      active: "{{count}} aktiv",
      clear: "Filter {{name}} entfernen",
      nobody: "Niemand",
      none: "Nichts gefunden",
      open: "Filter",
      reset: "Zurücksetzen",
      search: "{{name}} suchen",
      several: "{{count}} gewählt",
      show_one: "{{count}} Flag zeigen",
      show_other: "{{count}} Flags zeigen",
      showNone: "Keine Treffer",
      state: "Stand",
      title: "Filter und Sortierung",
    },
    group: "Nach Stand gruppieren",
    noEnvironment: {
      lead: "Ein Flag hat in jeder Umgebung einen eigenen Stand, zum Beispiel in Staging und Produktion.",
      open: "Zu den Einstellungen",
      title: "Noch keine Umgebung",
    },
    noHits: {
      beyond_one: "„{{query}}“ passt zu {{count}} Flag außerhalb der Filter.",
      beyond_other:
        "„{{query}}“ passt zu {{count}} Flags außerhalb der Filter.",
      clearFilters: "Filter entfernen",
      filters: "In {{environment}} passt kein Flag zu diesen Filtern.",
      search:
        "Nichts in Name, Schlüssel, Beschreibung, Thema, Variante oder Verantwortlich passt zu „{{query}}“.",
      title: "Kein Flag gefunden",
    },
    none: {
      lead: "Ein Flag schaltet einen Teil deiner App an und aus, ohne neue Version.",
      title: "Noch kein Flag",
    },
    rules_one: "{{count}} Regel",
    rules_other: "{{count}} Regeln",
    search: "Flags suchen",
    searchClear: "Suche leeren",
    sort: {
      best: "Beste Treffer zuerst",
      changed: "Lange nicht geändert",
      changedDown: "Zuletzt geändert",
      group: "Nach Stand gruppiert",
      label: "Sortierung",
      name: "Name A bis Z",
      nameDown: "Name Z bis A",
      share: "Kleinster Anteil",
      shareDown: "Größter Anteil",
    },
    sortable: "Sortierbar",
    state: {
      new: "Nicht eingerichtet",
      off: "Aus",
      on: "An für alle",
      partial: "Teilweise an",
    },
    title: "Flags",
    variantHit: "Variante",
    variant: {
      off: "Aus",
      on: "An",
    },
  },
  jump: {
    all_one: "{{count}} Treffer in der Liste",
    all_other: "Alle {{count}} Treffer in der Liste",
    changed: "Zuletzt geändert",
    close: "Treffer schließen",
    current: "Gerade offen",
    label: "Zu einem Flag springen",
    none: "Kein Flag passt zu „{{query}}“.",
    opened: "Zuletzt geöffnet",
  },
  people: {
    unknown: "Unbekannte Person",
  },
};
