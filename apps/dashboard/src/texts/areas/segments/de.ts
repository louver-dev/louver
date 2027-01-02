import type { Translation } from "@louver/i18n/i18n";

import type { segmentsTextsEn } from "./en.ts";

/** The texts of the segments of a project. */
export const segmentsTextsDe: Translation<typeof segmentsTextsEn> = {
  changes: {
    added: "Dazu",
    changed: "Geändert",
    removed: "Herausgenommen",
  },
  columns: {
    changed: "Letzte Änderung",
    members: "Wer dazugehört",
    segment: "Segment",
    uses: "Genutzt von",
  },
  count_one: "{{count}} Segment",
  count_other: "{{count}} Segmente",
  countOf_one: "{{shown}} von {{count}} Segment",
  countOf_other: "{{shown}} von {{count}} Segmenten",
  create: {
    lead: "Es ist in jeder Umgebung leer, bis du jemanden aufnimmst.",
    open: "Neues Segment",
    submit: "Segment anlegen",
  },
  delete: {
    confirm: "Segment löschen",
    inUse: "Nimm es zuerst aus den Regeln dieser Flags:",
    inUseTitle: "{{name}} wird noch genutzt",
    lead: "Das Segment verschwindet in jeder Umgebung, mit allen, die dazugehören, und mit seinem Verlauf.",
    open: "Löschen",
    title: "{{name}} löschen?",
    unused: "Kein Flag nutzt es.",
  },
  details: {
    keyTaken: "Diesen Schlüssel hat schon ein anderes Segment.",
    open: "Details ändern",
    submit: "Details speichern",
  },
  history: {
    empty:
      "In <environment>{{environment}}</environment> hat noch niemand jemanden aufgenommen.",
  },
  list: {
    heading: "Segmente in {{environment}}",
    more: "Mehr Segmente zeigen",
    mostShown:
      "Die Liste endet nach {{rows}} Segmenten. Die übrigen findest du mit der Suche.",
    noHits:
      "„{{query}}“ steht in keinem Namen, Schlüssel und keiner Beschreibung.",
    noHitsTitle: "Kein Segment gefunden",
    none: "Ein Segment ist eine Gruppe, die du in den Regeln vieler Flags nutzt, zum Beispiel „Beta-Tester“ mit allen, die Neues zuerst sehen. Ändert sich die Gruppe, ändern sich alle diese Flags mit.",
    noneTitle: "Noch kein Segment",
    search: "Segmente suchen",
    unused: "Kein Flag",
  },
  members: {
    add: "Schlüssel hinzufügen",
    always: "Dabei",
    invalid:
      "Louver nimmt das nicht an. Vielleicht ist ein Schlüssel oder eine Bedingung nicht erlaubt.",
    keyHint:
      "Nimm die Schlüssel, die deine App sendet, zum Beispiel die IDs von Personen, getrennt durch Kommas oder Zeilen. Sie gelten vor allen Regeln.",
    keys: "Schlüssel",
    lead: "Louver prüft von oben nach unten. Ein ausgeschlossener Schlüssel ist nie dabei, ein aufgenommener immer. Für alle anderen reicht eine Regel, bei der alle Bedingungen passen.",
    missing: "Dieses Segment oder diese Umgebung gibt es nicht mehr.",
    missingKeys: "Gib mindestens einen Schlüssel ein.",
    never: "Nicht dabei",
    review: "Es gilt sofort für jedes Flag, das dieses Segment hier nutzt.",
    status: "Zugehörigkeit",
    title: "Wer zum Segment gehört",
    tooLarge:
      "Nicht gespeichert, denn das Segment ist zu groß. Schlüssel und Regeln dürfen zusammen höchstens 1 MB groß sein, das sind etwa 27.000 UUIDs. Nimm Schlüssel heraus oder ersetze sie durch eine Regel.",
  },
  missing: {
    lead: "Jemand hat es gelöscht, oder die Adresse ist falsch.",
    title: "Dieses Segment gibt es nicht",
    toList: "Alle Segmente zeigen",
    withDraft:
      "Jemand hat es gelöscht. Deine Änderungen daran lassen sich nicht mehr speichern.",
  },
  noEnvironment:
    "Wer zu einem Segment gehört, legst du für jede Umgebung fest, zum Beispiel für Staging oder Produktion.",
  rights:
    "In <environment>{{environment}}</environment> können nur Admins Segmente ändern.",
  size: {
    empty: "leer",
    excluded: "{{count}} ausgeschlossen",
    included: "{{count}} aufgenommen",
    rules_one: "{{count}} Regel",
    rules_other: "{{count}} Regeln",
  },
  one: "Segment",
  title: "Segmente",
  uses: {
    active_one:
      "Damit ändert sich, wer was von {{count}} aktiven Flag bekommt:",
    active_other:
      "Damit ändert sich, wer was von {{count}} aktiven Flags bekommt:",
    activeNone: "Kein aktives Flag nutzt das Segment hier.",
    failed: "Die Flags, die das Segment nutzen, konnten nicht geladen werden.",
    found_one: "{{shown}} von {{count}} Flag, das das Segment nutzt",
    found_other: "{{shown}} von {{count}} Flags, die das Segment nutzen",
    lead: "Die Regeln dieser Flags fragen nach dem Segment.",
    left_one: "und {{count}} weiteres Flag",
    left_other: "und {{count}} weitere Flags",
    loading: "Die Flags, die das Segment nutzen, laden noch.",
    noHits:
      "Kein Flag, das das Segment nutzt, hat das im Namen oder Schlüssel.",
    none: "Kein Flag nutzt dieses Segment. Nimm es als Bedingung in die Regeln eines Flags auf.",
    search: "Diese Flags suchen",
  },
  view: {
    history: "Verlauf",
    label: "Teile des Segments",
    members: "Wer dazugehört",
    uses: "Genutzt von",
  },
};
