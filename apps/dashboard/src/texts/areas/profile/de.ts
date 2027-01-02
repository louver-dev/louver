import type { Translation } from "@louver/i18n/i18n";

import type { profileTextsEn } from "./en.ts";

/** The texts of the page about the signed-in person. */
export const profileTextsDe: Translation<typeof profileTextsEn> = {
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
  dark: "Dunkel",
  data: {
    action: "Meine Daten herunterladen",
    done: "Dein Browser speichert die Datei jetzt.",
    lead: "Eine Datei mit dem, was Louver über dich speichert, zum Beispiel deine Rollen, die Namen deiner Tokens und deine Einträge im Protokoll.",
    title: "Deine Daten",
  },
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
  twoFactor: {
    codes: "Ersatzcodes",
    codesTitle: "Speichere deine Ersatzcodes",
    key: "Schlüssel, falls du das Bild nicht scannen kannst",
    lead: "Für die Anmeldung brauchst du dann dein Passwort und einen Code aus einer App. Ein gestohlenes Passwort reicht also nicht.",
    next: "Weiter",
    off: "Sie ist aus.",
    on: "Sie ist an.",
    onlyNow:
      "Du siehst sie nur jetzt. Ohne dein Handy kommst du mit jedem Code einmal hinein. Bewahre sie sicher auf, und zwar dort, wo du auch ohne Handy herankommst.",
    openApp: "App auf diesem Gerät öffnen",
    picture: "QR-Code mit dem Schlüssel für deine App",
    renew: "Neue Ersatzcodes",
    renewLead: "Deine alten Ersatzcodes funktionieren dann nicht mehr.",
    renewTitle: "Neue Ersatzcodes erstellen?",
    scanLead:
      "Scanne das Bild mit einer Authenticator-App. Viele Passwortmanager können das auch. Gib dann den Code ein, den die App zeigt.",
    scanTitle: "Verbinde deine App",
    title: "Zwei-Faktor-Authentifizierung",
    turnOff: "Ausschalten",
    turnOffLead:
      "Dann reicht dein Passwort für die Anmeldung. Deine Ersatzcodes funktionieren nicht mehr.",
    turnOffTitle: "Zwei-Faktor-Authentifizierung ausschalten?",
    turnOn: "Einschalten",
    turnOnLead:
      "Du brauchst eine Authenticator-App auf deinem Handy oder einen Passwortmanager, der Codes zeigt.",
    turnOnTitle: "Zwei-Faktor-Authentifizierung einschalten",
  },
};
