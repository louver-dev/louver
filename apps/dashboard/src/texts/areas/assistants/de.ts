import type { Translation } from "@louver/i18n/i18n";

import type { assistantsTextsEn } from "./en.ts";

/** The texts for what acts for a person without the password: assistants and tokens. */
export const assistantsTextsDe: Translation<typeof assistantsTextsEn> = {
  claudeCodeSignIn: "Dann mit Claude Code anmelden",
  connect: "Assistent verbinden",
  firstTime:
    "Beim ersten Mal öffnet sich Louver im Browser und fragt, ob du den Zugriff erlaubst.",
  lead: "Ein Assistent wie Claude Code kann für dich Flags lesen und ändern. Du bestimmst, was er darf, und er hat nie mehr Rechte als du.",
  others: "Andere Assistenten",
  title: "Assistenten (MCP)",
  assistants: {
    assistant: "Assistent",
    connectedAt: "Verbunden",
    countOf_one: "{{shown}} von {{count}} Assistent",
    countOf_other: "{{shown}} von {{count}} Assistenten",
    gone: "{{name}} ist getrennt.",
    lastSeen: "Zuletzt aktiv",
    more: "Mehr Assistenten zeigen",
    mostShown:
      "Die Liste endet nach {{rows}} Assistenten. Die übrigen findest du mit der Suche.",
    noHits: "„{{query}}“ steht in keinem Namen und in keiner Website.",
    noHitsTitle: "Kein Assistent gefunden",
    none: "Noch kein Assistent verbunden.",
    question:
      "Der Assistent hat sofort keinen Zugriff mehr. Du kannst ihn jederzeit neu verbinden.",
    questionTitle: "{{name}} trennen?",
    remove: "Trennen",
    search: "Assistenten suchen",
    title: "Verbunden",
    unanswered:
      "Louver hat nicht geantwortet. Vielleicht ist {{name}} trotzdem getrennt.",
  },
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
    added: "„{{name}}“ ist angelegt. Der Token endet auf {{characters}}.",
    countOf_one: "{{shown}} von {{count}} Token",
    countOf_other: "{{shown}} von {{count}} Tokens",
    createdAt: "Angelegt",
    expired: "Abgelaufen am {{date}}",
    expiresAt: "Läuft ab",
    gone: "„{{name}}“ ist gelöscht.",
    lastCharacters: "endet auf {{characters}}",
    lead: "Für Skripte und Assistenten, die keinen Browser öffnen können.",
    more: "Mehr Tokens zeigen",
    mostShown:
      "Die Liste endet nach {{rows}} Tokens. Die übrigen findest du mit der Suche.",
    never: "Nie",
    noHits: "„{{query}}“ steht in keinem Namen und nicht am Ende eines Tokens.",
    noHitsTitle: "Kein Token gefunden",
    none: "Keine Tokens.",
    question: "Alles, was diesen Token nutzt, verliert sofort den Zugriff.",
    questionTitle: "„{{name}}“ löschen?",
    remove: "Löschen",
    search: "Tokens suchen",
    title: "Persönliche Tokens",
    token: "Token",
    unanswered:
      "Louver hat nicht geantwortet. Vielleicht ist „{{name}}“ trotzdem gelöscht.",
  },
};
