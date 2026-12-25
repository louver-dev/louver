import type { Translation } from "@louver/i18n/i18n";

import { checkTextsDe } from "./check/de.ts";
import { configTextsDe } from "./config/de.ts";
import { detailsTextsDe } from "./details/de.ts";
import { editorTextsDe } from "./editor/de.ts";
import type { en } from "./en.ts";
import { flagPageTextsDe } from "./flag-page/de.ts";
import { flagTextsDe } from "./flags/de.ts";

export const de: Translation<typeof en> = {
  ...checkTextsDe,
  ...configTextsDe,
  ...detailsTextsDe,
  ...editorTextsDe,
  ...flagPageTextsDe,
  ...flagTextsDe,
  account: {
    label: "Dein Konto",
    profile: "Profil",
    signOut: "Abmelden",
    signOutFailed: "Das Abmelden hat nicht geklappt.",
    stillSignedIn: "Du bist noch angemeldet",
  },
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
  changePassword: {
    assistants_one: "Ein Assistent wird getrennt.",
    assistants_other: "{{count}} Assistenten werden getrennt.",
    changed: "Passwort geändert.",
    current: "Aktuelles Passwort",
    currentMissing: "Gib dein aktuelles Passwort ein.",
    currentWrong: "Das ist nicht dein aktuelles Passwort.",
    everything:
      "Alle deine Assistenten werden getrennt und alle deine Tokens gelöscht.",
    nextMissing: "Gib ein neues Passwort ein.",
    question: "Passwort ändern?",
    submit: "Passwort ändern",
    tokens_one: "Ein Token wird gelöscht.",
    tokens_other: "{{count}} Tokens werden gelöscht.",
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
  copy: {
    copied: "Kopiert",
    copy: "Kopieren",
    failed:
      "Dein Browser hat es nicht erlaubt. Der Text ist markiert, kopiere ihn mit der Tastatur.",
  },
  createProject: {
    forbidden: "Nur Owner können ein Projekt anlegen.",
    key: "Schlüssel",
    keyHint: "später nicht mehr änderbar",
    keyInvalid:
      "Erlaubt sind Buchstaben, Ziffern, Punkte, Unterstriche und Bindestriche. Am Anfang steht ein Buchstabe oder eine Ziffer.",
    keyMissing: "Gib einen Schlüssel ein.",
    keyTaken: "Ein anderes Projekt hat diesen Schlüssel schon.",
    lead: "Ein Projekt enthält die Flags einer Anwendung, mit einem Stand je Umgebung.",
    name: "Name",
    nameMissing: "Gib einen Namen ein.",
    none: "Noch kein Projekt",
    submit: "Projekt anlegen",
    title: "Lege dein erstes Projekt an",
    unavailable: "Louver antwortet nicht. Versuch es gleich noch einmal.",
    waiting: "Bitte einen Owner, dich in ein Projekt aufzunehmen.",
  },
  createToken: {
    copy: "Token kopieren",
    done: "Fertig",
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
  form: {
    code: "Code aus dem Server-Log",
    codeMissing: "Kopiere den Code aus dem Server-Log.",
    codeWrong: "Falscher Code. Der richtige steht wieder im Log.",
    credentialsWrong: "E-Mail oder Passwort stimmt nicht.",
    email: "E-Mail",
    emailInvalid: "Diese E-Mail ist unvollständig. Beispiel: name@example.com",
    emailMissing: "Gib deine E-Mail ein.",
    name: "Name",
    nameMissing: "Gib deinen Namen ein.",
    passwordMissing: "Gib dein Passwort ein.",
    passwordTooShort_one: "Ein Zeichen fehlt noch.",
    passwordTooShort_other: "Es fehlen noch {{count}} Zeichen.",
    tooManyAttempts: "Zu viele Versuche. Warte kurz, dann geht es weiter.",
    unavailable: "Louver antwortet nicht. Versuch es gleich noch einmal.",
    waitIsOver: "Du kannst es jetzt noch einmal versuchen.",
    working: "Wird geprüft",
  },
  language: {
    label: "Sprache",
  },
  linkExpired: {
    lead: "Der Link gilt drei Tage und nur einmal. Bitte einen Owner um einen neuen Link.",
    title: "Dieser Link gilt nicht mehr",
    toSignIn: "Zur Anmeldung",
  },
  navigation: {
    access: "Zugang",
    assistants: "Assistenten",
    auditLog: "Protokoll",
    closeMenu: "Menü schließen",
    flags: "Flags",
    home: "Louver, alle Flags",
    label: "Bereiche",
    menu: "Menü",
    project: "Projekt {{name}}",
    segments: "Segmente",
    settings: "Einstellungen",
    skip: "Zum Inhalt",
    users: "Nutzer",
  },
  notFound: {
    lead: "Die Adresse stimmt nicht, oder du hast keinen Zugriff auf die Seite.",
    title: "Diese Seite gibt es nicht",
    toStart: "Zur Startseite",
  },
  password: {
    current: "Passwort",
    hide: "Passwort verbergen",
    new: "Neues Passwort",
    newHint: "mindestens {{length}} Zeichen",
    show: "Passwort anzeigen",
  },
  profile: {
    dark: "Dunkel",
    light: "Hell",
    nameLead: "Dein Name steht im Verlauf und im Protokoll.",
    nameSaved: "Name gespeichert.",
    nameTitle: "Name und Anmeldung",
    passwordLead:
      "Ein neues Passwort meldet dich in anderen Browsern ab, trennt alle Assistenten und löscht deine Tokens.",
    passwordTitle: "Passwort",
    saveName: "Name speichern",
    signOutLead: "Beendet die Sitzung in diesem Browser.",
    system: "System",
    themeTitle: "Darstellung",
    title: "Profil",
  },
  question: {
    cancel: "Abbrechen",
  },
  setPassword: {
    submit: "Passwort speichern",
    title: "Passwort festlegen",
  },
  setup: {
    lead: "Du legst das erste Konto an und wirst damit Owner.",
    submit: "Konto anlegen",
    title: "Louver einrichten",
  },
  signIn: {
    forgotten: "Passwort vergessen? Bitte einen Owner um einen neuen Link.",
    otherAddress: "Louver hat eine andere Adresse",
    otherAddressLead:
      "Hier kann sich niemand anmelden. Öffne stattdessen diese Adresse:",
    passwordSaved: "Dein Passwort ist gespeichert. Melde dich jetzt damit an.",
    sessionOver:
      "Deine Sitzung ist abgelaufen. Melde dich wieder an, dann geht es dort weiter, wo du warst.",
    submit: "Anmelden",
    title: "Anmelden",
    wait_one: "Noch 1 Sekunde",
    wait_other: "Noch {{count}} Sekunden",
  },
  theme: {
    dark: "Dunkle Ansicht",
    light: "Helle Ansicht",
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
  unavailable: {
    busy: "Zu viele Versuche. Warte kurz und versuch es dann noch einmal.",
    connection: "Louver antwortet nicht. Prüf deine Verbindung.",
    failedAgain: "Auch der Versuch um {{time}} hat nicht geklappt.",
    late: "Das dauert länger als sonst.",
    loading: "Wird geladen",
    reload: "Seite neu laden",
    retry: "Noch einmal versuchen",
    server: "Auf dem Server ist ein Fehler passiert. An dir liegt es nicht.",
    title: "Diese Seite lädt gerade nicht",
    unknown: "Da ist etwas schiefgegangen. An dir liegt es nicht.",
  },
  upcoming: {
    auditLog: {
      items:
        "Änderungen an Flags, Segmenten und Umgebungen\nNeue und gelöschte SDK-Keys\nVerbundene und getrennte Assistenten\nFilter nach Person, Umgebung und Art",
      lead: "Wer hat wann was geändert.",
      title: "Protokoll",
    },
    note: "Diese Seite ist noch nicht fertig. Sie zeigt später:",
    segments: {
      items:
        "Alle Segmente mit Name, Schlüssel und Größe\nWer dazugehört, je Umgebung\nWelche Flags ein Segment nutzen\nVerlauf jeder Änderung",
      lead: "Gruppen von Personen, die du in Regeln wiederverwendest.",
      title: "Segmente",
    },
    settings: {
      items:
        "Umgebungen anlegen, umbenennen und auf Admins beschränken\nSDK-Keys je Umgebung\nMitglieder und ihre Rolle: lesen, bearbeiten, verwalten\nProjekt umbenennen oder löschen",
      lead: "Alles, was dieses Projekt betrifft.",
      title: "Einstellungen",
    },
    users: {
      items:
        "Neue Nutzer über einen Link einladen\nLink für ein neues Passwort erstellen\nAndere zu Ownern machen\nNutzer entfernen",
      lead: "Alle, die sich bei dieser Installation anmelden können. Diese Seite sehen nur Owner.",
      title: "Nutzer",
    },
  },
};
