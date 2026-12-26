import type { Translation } from "@louver/i18n/i18n";

import type { assistantsTextsEn } from "./en.ts";

/** The texts for what acts for a person without the password: assistants and tokens. */
export const assistantsTextsDe: Translation<typeof assistantsTextsEn> = {
  assistant: "Assistent",
  claudeCodeSignIn: "Dann mit Claude Code anmelden",
  connect: "Assistent verbinden",
  connected: "Verbunden",
  connectedAt: "Verbunden",
  disconnect: "Trennen",
  firstTime:
    "Beim ersten Mal öffnet sich Louver im Browser und fragt, ob du den Zugriff erlaubst.",
  gone: "{{name}} ist getrennt.",
  lastSeen: "Zuletzt aktiv",
  lead: "Ein Assistent wie Claude Code kann für dich Flags lesen und ändern. Du bestimmst, was er darf, und er hat nie mehr Rechte als du.",
  none: "Noch kein Assistent verbunden.",
  others: "Andere Assistenten",
  question:
    "Der Assistent hat sofort keinen Zugriff mehr. Du kannst ihn jederzeit neu verbinden.",
  questionTitle: "{{name}} trennen?",
  unanswered:
    "Louver hat nicht geantwortet. Vielleicht ist {{name}} trotzdem getrennt.",
  title: "Assistenten (MCP)",
  createToken: {
    copy: "Token kopieren",
    forever: "Nie",
    latest: "Am {{date}}, dem letztmöglichen Tag",
    limited:
      "Diese Installation begrenzt, wie lange ein Token gilt. Die längste mögliche Zeit ist jetzt gewählt.",
    month: "In 30 Tagen",
    nameHint: "wofür du ihn brauchst",
    nameMissing: "Gib dem Token einen Namen.",
    nameTooLong: "Höchstens 100 Zeichen.",
    onlyNow:
      "Du siehst ihn nur jetzt. Danach zeigt Louver nur noch die letzten vier Zeichen.",
    open: "Token anlegen",
    quarter: "In 90 Tagen",
    submit: "Anlegen",
    year: "In einem Jahr",
  },
  tokens: {
    createdAt: "Angelegt",
    delete: "Löschen",
    expired: "Abgelaufen am {{date}}",
    expiresAt: "Läuft ab",
    gone: "„{{name}}“ ist gelöscht.",
    lastCharacters: "endet auf {{characters}}",
    lead: "Für Skripte und Assistenten, die keinen Browser öffnen können.",
    never: "Nie",
    none: "Keine Tokens.",
    question: "Alles, was diesen Token nutzt, verliert sofort den Zugriff.",
    questionTitle: "„{{name}}“ löschen?",
    unanswered:
      "Louver hat nicht geantwortet. Vielleicht ist „{{name}}“ trotzdem gelöscht.",
    title: "Persönliche Tokens",
    token: "Token",
  },
};
