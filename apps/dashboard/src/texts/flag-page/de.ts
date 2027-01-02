import type { Translation } from "@louver/i18n/i18n";

import type { flagPageTextsEn } from "./en.ts";

/** The texts of the page of one flag. */
export const flagPageTextsDe: Translation<typeof flagPageTextsEn> = {
  flag: {
    back: "Flags",
    changed: "Letzte Änderung {{time}}",
    changedBy: "Letzte Änderung {{time}} von <person>{{person}}</person>",
    copyKey: {
      copied: "Kopiert",
      copy: "Schlüssel kopieren",
      failed:
        "Dein Browser erlaubt das nicht. Markiere den Schlüssel, um ihn zu kopieren.",
    },
    facts: {
      browsers: "Browser und Server",
      created: "Angelegt",
      label: "Über das Flag",
      nobody: "Niemand",
      readBy: "Abrufbar für",
      servers: "Nur Server",
      tags: "Themen",
    },
    missing: {
      lead: "Jemand hat es gelöscht, oder die Adresse stimmt nicht.",
      title: "Dieses Flag gibt es nicht",
      toList: "Alle Flags zeigen",
      withDraft:
        "Jemand hat es gelöscht. Deine Änderungen daran lassen sich nicht mehr speichern.",
    },
    notConfigured:
      "In <environment>{{environment}}</environment> noch nicht eingerichtet",
    rights: {
      adminsOnly:
        "In <environment>{{environment}}</environment> dürfen nur Admins Flags ändern.",
      viewer: "Du darfst hier nur lesen. Frag einen Admin nach mehr Rechten.",
    },
    title: "Flag",
    view: {
      history: "Verlauf",
      label: "Teile des Flags",
      rules: "Regeln",
      variants: "Varianten",
    },
  },
  history: {
    by: "von <person>{{person}}</person>",
    current: "Gilt jetzt",
    empty:
      "In <environment>{{environment}}</environment> hat noch niemand das Flag eingerichtet.",
    failed: "Der Verlauf lädt nicht.",
    first: "Zum ersten Mal eingerichtet",
    from: "Vorher:",
    keyDeleted: "Am {{day}} wurde aus diesem Stand ein Schlüssel gelöscht.",
    missing: {
      lead: "Der neueste in {{environment}} ist Stand {{newest}}.",
      title: "Stand {{revision}} gibt es nicht",
    },
    more: "Ältere zeigen",
    revision: "Stand {{revision}}",
    restore: "Stand {{revision}} in den Entwurf holen",
    same: "Ohne Änderung gespeichert",
    sameWithoutKey: "Hat einen Schlüssel entfernt, der jetzt gelöscht ist",
    to: "Nachher:",
    whole: "Den ganzen Verlauf zeigen",
  },
  rules: {
    always: "Ohne Bedingung, passt immer",
    byKind: "Verteilt nach {{kind}}",
    everyone: "Alle",
    everyoneElse: "Alle anderen",
    gets: "Bekommt",
    getsWhenOn: "Bekommt, wenn an",
    off: "Das Flag ist aus",
    offLead:
      "Alle bekommen <variant>{{variant}}</variant>. Die Regeln gelten, sobald das Flag an ist.",
    on: "Das Flag ist an",
    onLead:
      "Die Regeln gelten von oben nach unten. Die erste, die passt, entscheidet.",
    onLeadByKind:
      "Es gibt keine Regeln. Diese Anteile gelten für alle mit einem Schlüssel für {{kind}}. Wer keinen hat, bekommt <variant>{{variant}}</variant>.",
    onLeadDivided:
      "Es gibt keine Regeln. Alle werden nach diesen Anteilen verteilt.",
    onLeadElseByKind:
      "Die Regeln gelten von oben nach unten. Die erste, die passt, entscheidet. Passt keine, bekommt <variant>{{variant}}</variant>, wer keinen Schlüssel für {{kind}} hat.",
    onLeadPlain: "Alle bekommen dasselbe, denn es gibt keine Regeln.",
    person: "Person",
    serves: "Regel {{place}} liefert",
    whenOff: "Wenn das Flag aus ist, bekommen alle",
    who: "Wer",
  },
  variants: {
    name: "Variante",
    value: "Wert",
  },
};
