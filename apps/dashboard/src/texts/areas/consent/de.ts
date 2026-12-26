import type { Translation } from "@louver/i18n/i18n";

import type { consentTextsEn } from "./en.ts";

/** The texts of the page that asks whether an assistant may act for a person. */
export const consentTextsDe: Translation<typeof consentTextsEn> = {
  account: "Dein Konto",
  allow: "Erlauben",
  app: "die App „{{name}}“",
  caution:
    "Erlaube es nur, wenn du das gerade selbst in deinem Assistenten gestartet hast.",
  destination: "Führt zurück zu",
  lead: "Ein Assistent möchte in Louver für dich arbeiten.",
  name: "Nennt sich",
  refuse: "Ablehnen",
  thisDevice: "ein Programm auf diesem Gerät",
  title: "Zugriff erlauben?",
  untilDisconnected:
    "Er bleibt verbunden, bis du ihn trennst. Seinen Zugriff kannst du jederzeit ändern.",
  untilSignOut: "Er bleibt verbunden, bis du dich abmeldest.",
  unverified:
    "Den Namen hat der Assistent selbst gewählt. Louver hat nicht geprüft, wer dahintersteht.",
  website: "Website",
};
