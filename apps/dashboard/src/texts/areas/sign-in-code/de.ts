import type { Translation } from "@louver/i18n/i18n";

import type { signInCodeTextsEn } from "./en.ts";

/** The texts about the code that a sign-in with two-factor authentication asks for. */
export const signInCodeTextsDe: Translation<typeof signInCodeTextsEn> = {
  app: "Code aus der App",
  appIncomplete: "Der Code hat 6 Ziffern.",
  appLead: "Öffne deine Authenticator-App und gib den Code für Louver ein.",
  appMissing: "Gib den Code aus deiner App ein.",
  appTitle: "Code eingeben",
  appWrong: "Falscher Code. Die App zeigt alle 30 Sekunden einen neuen.",
  back: "Zurück",
  backup: "Ersatzcode",
  backupLead:
    "Gib einen der Codes ein, die du beim Einschalten der Zwei-Faktor-Authentifizierung gespeichert hast. Jeder Code gilt einmal.",
  backupMissing: "Gib einen Ersatzcode ein.",
  backupTitle: "Ersatzcode verwenden",
  backupWrong: "Dieser Code ist falsch, oder du hast ihn schon benutzt.",
  locked:
    "Zu viele falsche Codes. Warte 15 Minuten und melde dich dann neu an.",
  lostBoth:
    "Kein Handy und kein Ersatzcode? Bitte einen Owner, deine Zwei-Faktor-Authentifizierung auszuschalten.",
  over: "Die Anmeldung hat zu lange gedauert, oder der Code war zu oft falsch. Gib dein Passwort noch einmal ein.",
  trust: "Diesen Browser merken",
  trustHint: "Er braucht 30 Tage lang keinen Code.",
  useApp: "App verwenden",
  useBackup: "Ersatzcode verwenden",
};
