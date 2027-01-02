import type { Translation } from "@louver/i18n/i18n";

import type { contextKeysTextsEn } from "./en.ts";

/** The texts of the page that deletes a key from all flags and segments. */
export const contextKeysTextsDe: Translation<typeof contextKeysTextsEn> = {
  attributes: "Lösch ihn auch aus Regeln über",
  attributesNote:
    "Lass ein Merkmal weg, das mehrere Leute teilen, zum Beispiel ihren Manager. Sonst können diese Leute einen anderen Wert bekommen.",
  auditLog: "Im Protokoll ansehen",
  changed:
    "Inzwischen hat sich etwas geändert, deshalb hat Louver die Löschung nicht begonnen.",
  counts: {
    flags_one: "einem Flag",
    flags_other: "{{count}} Flags",
    olderVersions_one: "einem älteren Stand",
    olderVersions_other: "{{count}} älteren Ständen",
    segments_one: "einem Segment",
    segments_other: "{{count}} Segmenten",
  },
  delete: "Überall löschen",
  deleted: "Louver hat den Schlüssel aus {{places}} gelöscht.",
  deleting: "Louver löscht den Schlüssel. Das kann etwas dauern.",
  forbidden:
    "Du bist kein Owner mehr, deshalb hat Louver nichts weiter gelöscht.",
  found: "Der Schlüssel steht in {{places}}",
  key: "Schlüssel",
  keyHint: "so, wie deine App ihn schickt",
  keyMissing: "Gib den Schlüssel ein.",
  keySpaces:
    "Louver sucht {{key}}, mit dem Leerzeichen oder Zeilenumbruch am Rand.",
  kind: "Art",
  kindWrong: "Gib eine Art ohne Leerzeichen ein, zum Beispiel user.",
  lead: "Nimmt die ID oder die E-Mail einer Person aus allen Flags und Segmenten, in allen Projekten und auch in älteren Ständen. Diese Seite sehen nur Owner.",
  loses: "{{environment}} verliert {{losses}}.",
  losses: {
    changedRules_one: "den Schlüssel in einer Regel",
    changedRules_other: "den Schlüssel in {{count}} Regeln",
    deletedRules_one: "eine ganze Regel",
    deletedRules_other: "{{count}} ganze Regeln",
    entries_one: "einen Eintrag",
    entries_other: "{{count}} Einträge",
  },
  maybeLeft: "Es kann noch etwas übrig sein.",
  notFound: "Kein Flag und kein Segment verliert etwas",
  older_one: "Ein älterer Stand verliert den Schlüssel.",
  older_other: "{{count}} ältere Stände verlieren den Schlüssel.",
  problem: {
    changing:
      "Gerade ändert jemand ein Projekt, deshalb kann Louver keine sichere Antwort geben. Such gleich noch einmal.",
    forbidden:
      "Du bist kein Owner mehr, deshalb kannst du keine Schlüssel suchen.",
  },
  question: {
    text: "Louver löscht ihn aus {{places}}. Das lässt sich nicht rückgängig machen. Backups haben ihn noch, und wer gerade ein Flag offen hat, kann ihn wieder speichern.",
    title: "Den Schlüssel {{key}} überall löschen?",
  },
  result: "Ergebnis",
  rulesAboutParts_one:
    "Eine Regel sucht den Schlüssel als Teil eines Textes, zum Beispiel mit „enthält“. Sie hat also auch andere Leute getroffen, und die können einen anderen Wert bekommen.",
  rulesAboutParts_other:
    "{{count}} Regeln suchen den Schlüssel als Teil eines Textes, zum Beispiel mit „enthält“. Sie haben also auch andere Leute getroffen, und die können einen anderen Wert bekommen.",
  savedAgain:
    "Louver hat den Schlüssel gelöscht, aber inzwischen hat jemand ein Projekt geändert, er kann also wieder da sein.",
  search: "Suchen",
  shown: {
    changed: "Das würde Louver jetzt löschen.",
    deleted: "Das ist noch übrig.",
    savedAgain: "Das findet Louver jetzt.",
  },
  similar:
    "Diese sehen ähnlich aus und bleiben. Wähl einen aus, um nach ihm zu suchen.",
  similarKey: "{{key}} ({{kind}})",
  texts:
    "Er steht hier auch in einem Namen, einer Beschreibung, einem Tag oder einer Variante, oder eine Regel vergleicht mit ihm als Zahl oder Namen. Das ändert Louver nicht, mach es also von Hand. Ältere Stände behalten ihn.",
  title: "Schlüssel löschen",
  unanswered:
    "Louver hat nicht geantwortet. Vielleicht löscht es noch, such also gleich noch einmal.",
  wholeRules:
    "Eine ganze Regel verschwindet, wenn sie nur auf diesen Schlüssel passte.",
};
