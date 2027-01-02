import type { Translation } from "@louver/i18n/i18n";

import type { editorTextsEn } from "./en.ts";

/** The texts of the editor for the rules of a flag, and of the draft that comes from it, in German. */
export const editorTextsDe: Translation<typeof editorTextsEn> = {
  chooseSegment: "Segment auswählen",
  draft: {
    bringBack: "Zurückholen",
    change: "Änderung ansehen",
    changes_one: "{{count}} Änderung ansehen",
    changes_other: "{{count}} Änderungen ansehen",
    close: "Meldung schließen",
    complete: "Regel {{place}} ergänzen",
    completeEverybody: "„{{everybody}}“ ergänzen",
    discard: "Verwerfen",
    discarded: "Entwurf verworfen",
    label: "Dein Entwurf",
    more_one: "und {{count}} weitere Änderung",
    more_other: "und {{count}} weitere Änderungen",
    outdated: {
      byOne: "Inzwischen hat <person>{{person}}</person> etwas gespeichert",
      byOthers:
        "Inzwischen haben <person>{{person}}</person> etwas gespeichert",
      bySomebody: "Inzwischen hat jemand etwas gespeichert",
      discard: "Meine verwerfen",
      lead: "Dein Entwurf kommt von einem älteren Stand. Verloren ist nichts: Setz deine Änderungen obendrauf, oder mach mit dem gespeicherten Stand weiter.",
      same: "Der gespeicherte Stand ist derselbe, mit dem du angefangen hast.",
      takeOver: "Meine obendrauf setzen",
    },
    refused: {
      conflict:
        "Nicht gespeichert, denn es gibt einen neueren Stand. Er lädt gerade.",
      forbidden: "Du darfst hier nicht mehr speichern. Frag einen Admin.",
      invalid:
        "Louver nimmt das nicht an. Vielleicht gibt es eine Variante oder ein Segment nicht mehr.",
      missing: "Dieses Flag oder diese Umgebung gibt es nicht mehr.",
      signedOut:
        "Nicht gespeichert, denn deine Sitzung war abgelaufen. Dein Entwurf ist noch da.",
      tooLarge:
        "Nicht gespeichert, denn das Flag ist zu groß. Ausnahmen und Regeln dürfen zusammen höchstens 1 MB groß sein. Nimm einige heraus oder leg die Schlüssel in ein Segment.",
      unavailable:
        "Louver hat nicht geantwortet. Dein Entwurf ist noch da. Vielleicht ist er trotzdem gespeichert. Sieh nach, bevor du es noch einmal versuchst.",
    },
    review: {
      admins:
        "In <environment>{{environment}}</environment> dürfen nur Admins speichern.",
      back: "Weiter bearbeiten",
      lead: "Das gilt sofort für alle, die das Flag hier abrufen.",
      save: "In {{environment}} speichern",
      title: "In {{environment}} speichern?",
    },
    saved: "In <environment>{{environment}}</environment> gespeichert",
    takeFrom: "Stand übernehmen aus",
    takeFromAnyway: "Durch den Stand aus {{name}} ersetzen",
    takeFromChanged:
      "Du hast inzwischen etwas geändert. Deine Änderungen sind noch da.",
    takeFromSame: "{{name}} hat schon denselben Stand.",
    takeFromFailed: "Dieser Stand lädt nicht. Versuch es noch einmal.",
    undo: "Rückgängig",
    undoSave: "Speichern rückgängig machen",
    unfinished: {
      attribute: "{{row}} ist nicht fertig. Es fehlt ein Merkmal.",
      everybody: "„{{everybody}}“",
      grouped:
        "{{row}} ist nicht fertig. Schreib die Zahl ohne Tausendertrennzeichen.",
      kind: "{{row}} ist nicht fertig. Es fehlt eine Art.",
      notANumber: "{{row}} ist nicht fertig. Es fehlt eine Zahl.",
      rule: "Regel {{place}}",
      segment: "{{row}} ist nicht fertig. Es fehlt ein Segment.",
      share: "{{row}} ist nicht fertig. Ein Anteil stimmt nicht.",
      value: "{{row}} ist nicht fertig. Es fehlt ein Wert.",
    },
  },
  addCondition: "Bedingung",
  addRule: "Regel hinzufügen",
  addSegment: "Segment",
  addSegmentRule: "Regel für ein Segment",
  addTarget: "Ausnahme hinzufügen",
  attribute: "Merkmal",
  conditions: "Wenn alles davon passt",
  deleteKey: "Eine E-Mail überall löschen",
  distribution: "Verteilung",
  distributionHint: "Die Anteile stellst du oben in der Zeile ein.",
  distributionStays: {
    kind: "Derselbe Schlüssel für {{kind}} bekommt immer dieselbe Variante.",
    person: "Dieselbe Person bekommt immer dieselbe Variante.",
  },
  divideBy: "Verteilen nach",
  emailNote:
    "Das sieht nach einer E-Mail aus. Eine ID, die deine App sendet, ist besser, denn dieser Eintrag bleibt im Verlauf.",
  everybodyGets: "Sie bekommen",
  gap: {
    attribute: "Gib ein Merkmal ein, zum Beispiel country.",
    grouped: "Schreib 1000 ohne Tausendertrennzeichen.",
    kind: "Gib eine Art ohne Leerzeichen ein, zum Beispiel user.",
    notANumber: "Gib eine Zahl ein.",
    segment: "Wähl ein Segment.",
    value: "Gib einen Wert ein.",
  },
  inSegment: "ist im Segment",
  attributeList: {
    close: "Liste schließen",
    label: "Vorschläge",
    no: "Nein",
    values: "Werte, die Apps beschreiben",
    yes: "Ja",
  },
  keys: {
    all: "Alle {{count}} Schlüssel",
    found_one: "{{count}} Schlüssel gefunden",
    found_other: "{{count}} Schlüssel gefunden",
    more: "Weitere Schlüssel zeigen",
    none: "Kein Schlüssel gefunden",
    search: "Schlüssel suchen",
    shown: "{{shown}} von {{count}} Schlüsseln",
  },
  kind: "Art",
  mark: {
    changed: "Geändert",
    moved: "Verschoben",
    new: "Neu",
    unfinished: "Unfertig",
  },
  moveDown: "Nach unten",
  moveUp: "Nach oben",
  newSegment: "Neues Segment",
  notInSegment: "ist nicht im Segment",
  oneVariant: "Eine Variante",
  openSegment: "{{name}} öffnen",
  operator: "Vergleich",
  order: {
    cancelled: "Regel {{rule}} bleibt an Stelle {{place}}.",
    dropped: "Die Regel steht jetzt an Stelle {{place}} von {{total}}.",
    handle: "Regel {{place}} verschieben",
    moved: "Stelle {{place}} von {{total}}.",
    pickedUp:
      "Regel {{rule}} aufgenommen. Verschieb sie mit den Pfeiltasten, leg sie mit Enter ab oder brich mit Escape ab.",
  },
  removeCondition: "Bedingung {{place}} entfernen",
  removeRule: "Regel löschen",
  removeTarget: "{{key}} entfernen",
  serveLabel: "Was sie bekommen",
  share: {
    label: "Anteil von {{variant}} in Prozent",
    notANumber: "Gib eine Zahl von 0 bis 100 ein.",
    tooExact: "Höchstens drei Stellen nach dem Komma.",
    tooMuch: "Höchstens 100.",
  },
  switch: "Das Flag ist an",
  targetHint:
    "Eine Ausnahme gilt vor allen Regeln. Nimm die Schlüssel, die deine App sendet, zum Beispiel die IDs von Personen, getrennt durch Kommas oder Zeilen.",
  targetKey: "Schlüssel",
  targetMissing: "Gib mindestens einen Schlüssel ein.",
  targetVariant: "Bekommt",
  theyGet: "Dann bekommen sie",
  unknown: {
    attribute:
      "Keine App beschreibt „{{name}}“. Prüf, ob es richtig geschrieben ist.",
    operator:
      "So wie Apps „{{name}}“ beschreiben, passt dieser Vergleich nie. Wähl einen anderen.",
    quotes:
      "Apps beschreiben „{{name}}“ als Text. Schreib {{values}}, mit Anführungszeichen.",
    values: "Keine App beschreibt den Wert {{values}} für „{{name}}“.",
  },
  value: "Wert",
  valueHint: "mit Kommas",
  values: "Werte",
};
