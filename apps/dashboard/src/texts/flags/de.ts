import { unknownPerson } from "@louver/contracts/user/unknown-person";
import type { Translation } from "@louver/i18n/i18n";

import type { flagTextsEn } from "./en.ts";

/** The texts of the flag list, the search for a flag and the form for a new one. */
export const flagTextsDe: Translation<typeof flagTextsEn> = {
  connection: {
    cannotSearch:
      "Louver kann gerade nicht suchen und filtern. Du siehst noch die Liste von vorher. Louver versucht es von selbst wieder.",
    lost: "Verbindung unterbrochen. Louver verbindet sich neu, bis dahin kann die Seite veraltet sein.",
  },
  createFlag: {
    addVariant: "Variante hinzufügen",
    clientSide: "Auch für Browser und mobile Apps",
    clientSideHint:
      "Alle, die deine App nutzen, können dann den Schlüssel und ihren Wert sehen.",
    description: "Beschreibung",
    descriptionTooLong: "Höchstens 2.000 Zeichen.",
    forbidden: "Du darfst hier nur lesen. Frag einen Admin nach mehr Rechten.",
    invalid: "Louver hat diese Werte nicht angenommen.",
    key: "Schlüssel",
    keyHint: "später nicht mehr änderbar",
    keyInvalid:
      "Erlaubt sind Buchstaben, Ziffern, Punkte, Unterstriche und Bindestriche. Am Anfang steht ein Buchstabe oder eine Ziffer.",
    keyMissing: "Gib einen Schlüssel ein.",
    keyTaken: "Ein anderes Flag hat diesen Schlüssel schon.",
    kind: {
      label: "Was liefert das Flag?",
      own: "Eigene Varianten",
      toggle: "An und aus",
      toggleHint: "Dein Code bekommt true oder false.",
    },
    lead: "Das neue Flag ist in jeder Umgebung aus, bis du es einschaltest.",
    name: "Name",
    nameMissing: "Gib einen Namen ein.",
    nameTooLong: "Höchstens 100 Zeichen.",
    nameOf: "Name von Variante {{number}}",
    open: "Neues Flag",
    optional: "optional",
    refused: "Louver hat diesen Wert nicht angenommen.",
    removeVariant: "Variante {{number}} entfernen",
    served: { off: "Wenn es aus ist", on: "Wenn das Flag an ist" },
    submit: "Flag anlegen",
    tags: "Themen",
    tagsInvalid: "Höchstens 20 Themen mit je höchstens 50 Zeichen.",
    textInvalid: "Ein Zeichen darin kann Louver nicht speichern.",
    value: "Wert",
    valueInvalid: "Das ist kein JSON. Setze Text in Anführungszeichen.",
    valueMissing: "Gib einen Wert ein.",
    valueOf: "Wert von Variante {{number}}",
    valueTooDeep: "Dieser Wert hat zu viele Ebenen.",
    variant: "Variante {{number}}",
    variantTaken: "Eine andere Variante heißt schon so.",
    variants: "Varianten",
    variantsFull: "Ein Flag hat höchstens {{most}} Varianten.",
    variantsKept:
      "Ein Flag hat höchstens {{most}} Varianten. Dieses ist älter und kann seine {{kept}} behalten, aber keine weiteren bekommen.",
    variantsSpare:
      "Dieses Flag kann höchstens {{most}} Varianten haben. Entferne {{spare}}, bevor du speicherst.",
    variantsHint: 'Schreibe jeden Wert als JSON: "blau", 42 oder {"größe": 3}.',
  },
  flags: {
    beyond_one:
      "{{count}} weiterer Treffer für „{{query}}“ außerhalb der Filter.",
    beyond_other:
      "{{count}} weitere Treffer für „{{query}}“ außerhalb der Filter.",
    byKind: "nach {{kind}}",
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
      more_one: "{{count}} weitere Option. Du findest sie mit der Suche.",
      more_other: "{{count}} weitere Optionen. Du findest sie mit der Suche.",
      moreLetters_one:
        "{{count}} weitere Option. Gib mehr Buchstaben ein, dann findest du sie.",
      moreLetters_other:
        "{{count}} weitere Optionen. Gib mehr Buchstaben ein, dann findest du sie.",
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
    missingEnvironment: {
      lead: "In diesem Projekt gibt es keine Umgebung „{{key}}“. Jemand hat sie gelöscht, oder die Adresse stimmt nicht.",
      open: "{{name}} zeigen",
      title: "Diese Umgebung gibt es nicht",
    },
    more: "Mehr Flags zeigen",
    mostShown:
      "Die Liste endet nach {{rows}} Flags. Die übrigen findest du mit der Suche und den Filtern.",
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
        "„{{query}}“ steht bei keinem Flag im Namen, im Schlüssel, in der Beschreibung, bei den Themen, Varianten oder Verantwortlichen.",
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
    noEnvironment:
      "Die Suche findet Flags, sobald dieses Projekt eine Umgebung hat.",
    none: "Kein Flag passt zu „{{query}}“.",
    opened: "Zuletzt geöffnet",
  },
  people: {
    unknown: unknownPerson.de,
  },
};
