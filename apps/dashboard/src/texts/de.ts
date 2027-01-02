import type { Translation } from "@louver/i18n/i18n";

import { checkTextsDe } from "#dashboard/texts/check/de.ts";
import { configTextsDe } from "#dashboard/texts/config/de.ts";
import { detailsTextsDe } from "#dashboard/texts/details/de.ts";
import { flagPageTextsDe } from "#dashboard/texts/flag-page/de.ts";
import { flagTextsDe } from "#dashboard/texts/flags/de.ts";

import type { en } from "./en.ts";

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
      text: "Du hast Änderungen nicht gespeichert. Es gibt sie nur in diesem Tab.",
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
  forgotten: {
    askOwner: "Bitte einen Owner um einen Link",
    askOwnerLead:
      "Dieses Louver verschickt keine Mails. Ein Owner kann dir auf der Seite „Nutzer“ einen Link erstellen. Gibt es keinen anderen Owner, braucht der Server zuerst einen Mailserver.",
    lead: "Ein neues Passwort setzt du mit einem Link.",
    sent: "Schau in deine Mails",
    sentLead:
      "Wenn {{email}} hier ein Konto hat, ist ein Link unterwegs. Er gilt eine Stunde. Nichts da? Schau in den Spam-Ordner, oder frag nach fünf Minuten noch einmal.",
    submit: "Link anfordern",
    title: "Passwort vergessen",
  },
  language: {
    label: "Sprache",
  },
  linkExpired: {
    lead: "Er wurde benutzt, es gibt einen neueren, oder er ist zu alt. Wähle „Passwort vergessen“ auf der Anmeldeseite, oder bitte einen Owner um einen neuen.",
    title: "Dieser Link gilt nicht mehr",
    toSignIn: "Zur Anmeldung",
  },
  navigation: {
    access: "Zugang",
    assistants: "Assistenten",
    auditLog: "Protokoll",
    chosenProject: "Projekt",
    closeMenu: "Menü schließen",
    deleteKey: "Schlüssel löschen",
    flags: "Flags",
    home: "Louver, alle Flags",
    label: "Bereiche",
    mails: "Mails",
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
  question: {
    cancel: "Abbrechen",
    running: "Einen Moment",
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
    errorId: "Wer Louver betreibt, findet den Fehler mit dieser ID im Log:",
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
