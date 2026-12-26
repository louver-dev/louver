import type { Translation } from "@louver/i18n/i18n";

import type { unseenTextsEn } from "./en.ts";

/** The texts about a secret that nobody saw, because the person left its page too early. */
export const unseenTextsDe: Translation<typeof unseenTextsEn> = {
  close: "Meldung schließen",
  link: "Du warst schon weg, bevor der Link für das neue Passwort da war. Niemand kann ihn noch einmal lesen. Lege einen neuen Link an.",
  sdkKey:
    "Du warst schon weg, bevor der neue SDK-Key „{{name}}“ da war. Niemand kann ihn noch einmal lesen, deshalb hat Louver ihn wieder gelöscht.",
  sdkKeyKept:
    "Du warst schon weg, bevor der neue SDK-Key „{{name}}“ da war. Niemand kann ihn noch einmal lesen, und Louver konnte ihn nicht löschen. Lösche ihn selbst.",
  token:
    "Du warst schon weg, bevor der neue Token „{{name}}“ da war. Niemand kann ihn noch einmal lesen, deshalb hat Louver ihn wieder gelöscht.",
  tokenKept:
    "Du warst schon weg, bevor der neue Token „{{name}}“ da war. Niemand kann ihn noch einmal lesen, und Louver konnte ihn nicht löschen. Lösche ihn selbst.",
};
