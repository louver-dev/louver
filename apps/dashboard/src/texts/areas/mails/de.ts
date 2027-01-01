import type { Translation } from "@louver/i18n/i18n";

import type { mailsTextsEn } from "./en.ts";

/** The texts of the page about the mails that Louver sends. */
export const mailsTextsDe: Translation<typeof mailsTextsEn> = {
  brandLead:
    "Sie stehen über jeder Mail. Der Name ist auch der Absender und kommt in den Texten vor.",
  brandTitle: "Name und Logo",
  choose: "Logo auswählen",
  lead: "Wie die Mails von Louver aussehen und ob sie ankommen. Diese Seite sehen nur Owner.",
  logo: "Logo",
  logoHint:
    "Ein Bild, zum Beispiel PNG oder SVG. Louver verkleinert es auf höchstens {{width}} × {{height}} Pixel. Ohne ein Logo für dunkle Bildschirme erscheint auch dort das andere.",
  off: "Dieses Louver verschickt noch keine Mails. Setze auf dem Server MAIL_FROM und SMTP_URL und starte ihn neu. Auf Cloudflare ersetzt das Binding EMAIL die SMTP_URL.",
  preview: {
    dark: "Auf einem dunklen Bildschirm",
    light: "Auf einem hellen Bildschirm",
  },
  problem: {
    "file-too-large":
      "Diese Datei ist größer als {{megabytes}} MB. Wähl eine kleinere.",
    "invalid-type": "Diese Datei ist kein Bild. Versuch es mit einem PNG.",
    "too-many-files": "Wähl nur eine Datei aus.",
    unreadable:
      "Dein Browser kann diese Datei nicht als Bild anzeigen. Versuch es mit einem PNG.",
  },
  remove: "Logo entfernen",
  save: "Speichern",
  saved: "Gespeichert. Neue Mails sehen so aus.",
  test: {
    lead: "Sie geht an {{email}}, mit dem gespeicherten Namen und Logo.",
    notSent:
      "Der Test hat nicht geklappt. Die Fehlermeldung lautet: „{{reason}}“",
    send: "Testmail schicken",
    sent: "Der Mailserver hat die Mail angenommen. Kommt sie nicht an, sieh im Spam-Ordner nach.",
    title: "Testmail",
  },
  title: "Mails",
};
