import type { Translation } from "@louver/i18n/i18n";

import type { assistantsTextsEn } from "./en.ts";

/** The texts for what acts for a person without the password: assistants and tokens. */
export const assistantsTextsDe: Translation<typeof assistantsTextsEn> = {
  assistants: {
    assistant: "Assistent",
    claudeCodeHint:
      "Gib danach in Claude Code /mcp ein und melde dich bei louver an.",
    connect: "Assistent verbinden",
    connected: "Verbunden",
    connectedAt: "Verbunden",
    disconnect: "Trennen",
    firstTime:
      "Beim ersten Mal öffnet sich Louver im Browser und fragt, ob du den Zugriff erlaubst.",
    gone: "{{name}} ist getrennt.",
    lastSeen: "Zuletzt aktiv",
    lead: "Ein Assistent wie Claude Code kann Flags lesen und ändern. Er hat dabei genau deine Rechte.",
    none: "Noch kein Assistent verbunden.",
    others: "Andere Assistenten",
    question:
      "Der Assistent hat sofort keinen Zugriff mehr. Du kannst ihn jederzeit neu verbinden.",
    questionTitle: "{{name}} trennen?",
    stays:
      "{{name}} ist noch verbunden. Louver antwortet nicht. Versuch es gleich noch einmal.",
    title: "Assistenten (MCP)",
  },
  consent: {
    account: "Dein Konto",
    allow: "Erlauben",
    allowed: "Zugriff erlaubt",
    allowedLead:
      "Geh zurück zu deinem Assistenten. Dieses Fenster kannst du schließen.",
    app: "die App „{{name}}“",
    caution:
      "Erlaube es nur, wenn du das gerade selbst in deinem Assistenten gestartet hast.",
    destination: "Führt zurück zu",
    lead: "Ein Assistent möchte in Louver für dich arbeiten.",
    lost: "Diese Anfrage gilt nicht mehr",
    lostLead:
      "Eine Anfrage gilt zehn Minuten. Verbinde den Assistenten noch einmal.",
    name: "Nennt sich",
    refuse: "Ablehnen",
    refused: "Zugriff abgelehnt",
    refusedLead:
      "Der Assistent hat keinen Zugriff. Dieses Fenster kannst du schließen.",
    rightToAct:
      "Flags und Segmente lesen, ändern und löschen und Projekte anlegen, mit genau deinen Rechten",
    rightToStay: "verbunden bleiben, bis du ihn trennst",
    rightsTitle: "Wenn du es erlaubst, kann der Assistent",
    thisDevice: "ein Programm auf diesem Gerät",
    title: "Zugriff erlauben?",
    toAssistants: "Meine Assistenten zeigen",
    untilSignOut: "verbunden bleiben, bis du dich abmeldest",
    unverified:
      "Den Namen hat der Assistent selbst gewählt. Louver hat nicht geprüft, wer dahintersteht.",
    website: "Website",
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
    stays:
      "„{{name}}“ ist noch da. Louver antwortet nicht. Versuch es gleich noch einmal.",
    title: "Persönliche Tokens",
    token: "Token",
  },
};
