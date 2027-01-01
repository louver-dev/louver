import type { Translation } from "@louver/i18n/i18n";

import type { unseenTextsEn } from "./en.ts";

/** The texts about what the page does not show: a server error, and what the person did not see because they left the page or closed the dialog too early. */
export const unseenTextsDe: Translation<typeof unseenTextsEn> = {
  backupCodes:
    "Du warst schon weg, bevor deine neuen Ersatzcodes da waren. Niemand kann sie noch einmal lesen, und frühere funktionieren nicht mehr. Erstelle in deinem Profil neue Ersatzcodes.",
  close: "Meldung schließen",
  label: "Meldungen",
  link: "Du warst schon weg, bevor der Link für das neue Passwort da war. Niemand kann ihn noch einmal lesen. Lege einen neuen Link an.",
  sdkKey:
    "Du warst schon weg, bevor der neue SDK-Key „{{name}}“ da war. Niemand kann ihn noch einmal lesen, deshalb hat Louver ihn wieder gelöscht.",
  sdkKeyKept:
    "Du warst schon weg, bevor der neue SDK-Key „{{name}}“ da war. Niemand kann ihn noch einmal lesen, und Louver konnte ihn nicht löschen. Lösche ihn selbst.",
  serverError:
    "Auf dem Server ist ein Fehler passiert. Wer Louver betreibt, findet ihn mit dieser ID im Log:",
  token:
    "Du warst schon weg, bevor der neue Token „{{name}}“ da war. Niemand kann ihn noch einmal lesen, deshalb hat Louver ihn wieder gelöscht.",
  tokenKept:
    "Du warst schon weg, bevor der neue Token „{{name}}“ da war. Niemand kann ihn noch einmal lesen, und Louver konnte ihn nicht löschen. Lösche ihn selbst.",
  unsaved:
    "Louver hat eine deiner Änderungen nicht bestätigt. Vielleicht ist sie nicht gespeichert, sieh also noch einmal nach.",
};
