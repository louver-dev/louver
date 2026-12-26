import type { Translation } from "@louver/i18n/i18n";

import { checkTextsDe } from "./check/de.ts";
import { configTextsDe } from "./config/de.ts";
import { detailsTextsDe } from "./details/de.ts";
import type { en } from "./en.ts";
import { flagPageTextsDe } from "./flag-page/de.ts";
import { flagTextsDe } from "./flags/de.ts";

export const de: Translation<typeof en> = {
  ...checkTextsDe,
  ...configTextsDe,
  ...detailsTextsDe,
  ...flagPageTextsDe,
  ...flagTextsDe,
  account: {
    maybeSignedOut: "Louver weiß nicht, ob du abgemeldet bist",
    profile: "Profil",
    signOut: "Abmelden",
    signOutFailed: "Das Abmelden hat nicht geklappt.",
    signOutUnsure: "Der Server hat nicht gesagt, ob das Abmelden geklappt hat.",
    stillSignedIn: "Du bist noch angemeldet",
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
  copy: {
    copied: "Kopiert",
    copy: "Kopieren",
    done: "Fertig",
    failed:
      "Dein Browser hat es nicht erlaubt. Der Text ist markiert, kopiere ihn mit der Tastatur.",
  },
  draft: {
    name: "Entwurf",
    signOut: {
      confirm: "Abmelden und Entwürfe verlieren",
      text: "Du hast Änderungen nicht gespeichert. Es gibt sie nur in diesem Browser.",
      title: "Mit offenen Entwürfen abmelden?",
    },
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
    nameTooLong: "Höchstens 100 Zeichen.",
    passwordMissing: "Gib dein Passwort ein.",
    passwordTooShort_one: "Ein Zeichen fehlt noch.",
    passwordTooShort_other: "Es fehlen noch {{count}} Zeichen.",
    tooManyAttempts: "Zu viele Versuche. Warte kurz, dann geht es weiter.",
    unanswered:
      "Louver hat nicht geantwortet. Vielleicht hat es trotzdem geklappt. Sieh nach, bevor du es noch einmal versuchst.",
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
    newProject: "Neues Projekt",
    project: "Projekt {{name}}",
    segments: "Segmente",
    settings: "Einstellungen",
    skip: "Zum Inhalt",
    users: "Nutzer",
  },
  noProject: {
    text: "Bitte einen Owner, dich in ein Projekt aufzunehmen.",
    title: "Noch kein Projekt",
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
  requestNotice: {
    allowed: "Zugriff erlaubt",
    allowedLead:
      "Geh zurück zu deinem Assistenten. Dieses Fenster kannst du schließen.",
    lost: "Diese Anfrage gilt nicht mehr",
    lostLead:
      "Eine Anfrage gilt zehn Minuten. Verbinde den Assistenten noch einmal.",
    refused: "Zugriff abgelehnt",
    refusedLead:
      "Der Assistent hat keinen Zugriff. Dieses Fenster kannst du schließen.",
    toAssistants: "Meine Assistenten zeigen",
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
    accountRemoved:
      "Dein Konto ist entfernt. Du kannst dich damit nicht mehr anmelden.",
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
};
