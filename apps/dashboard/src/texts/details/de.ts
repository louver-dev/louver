import type { Translation } from "@louver/i18n/i18n";

import type { detailsTextsEn } from "./en.ts";

/** The texts for changing what a flag is about, and for deleting it. */
export const detailsTextsDe: Translation<typeof detailsTextsEn> = {
  deleteFlag: {
    adminsOnly:
      "Nur Admins können dieses Flag löschen, denn in {{environments}} dürfen nur sie Flags ändern.",
    confirm: "Flag löschen",
    isOn: "Gerade ist es an in <environments>{{environments}}</environments>.",
    key: "Gib zum Löschen {{key}} ein",
    keyWrong: "Das ist nicht der Schlüssel des Flags.",
    lead: "Das Flag verschwindet in jeder Umgebung, mit seinen Regeln und dem Verlauf. Deine App bekommt dann den Ersatzwert aus ihrem Code.",
    open: "Löschen",
    title: "{{name}} löschen?",
  },
  details: {
    adminsOnly:
      "In {{environments}} dürfen nur Admins Flags ändern. Name, Beschreibung, Themen und Verantwortliche kannst du trotzdem ändern.",
    anEnvironment: "einer der Umgebungen",
    conflict:
      "Gerade hat jemand anderes gespeichert. Der neue Stand lädt, danach kannst du noch einmal speichern.",
    contested:
      "Während du geschrieben hast, hat jemand das auch geändert. Wenn du speicherst, gilt deine Fassung:",
    contestedNow: "jetzt {{value}}",
    empty: "leer",
    inUse:
      "Die Variante <variant>{{variant}}</variant> wird in <environment>{{environment}}</environment> noch benutzt. Nimm sie dort zuerst heraus.",
    maintainerRefused:
      "Diese Person hat keinen Zugang zu dem Projekt. Wähle eine andere.",
    open: "Angaben ändern",
    part: {
      clientSide: "Wo das Flag abrufbar ist",
      description: "Beschreibung",
      maintainer: "Verantwortlich",
      name: "Name",
      tags: "Themen",
      variants: "Varianten",
    },
    projectTags: "Themen aus dem Projekt",
    save: "Angaben speichern",
    savedPartly:
      "Gespeichert, bis auf das, was du seitdem geändert hast. Speichere noch einmal, damit es bleibt.",
    tagsHint: "mit Komma dazwischen",
    updated:
      "Jemand hat die Angaben geändert. Was du nicht angefasst hast, ist hier schon auf dem neuen Stand.",
  },
};
