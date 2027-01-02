import type { Translation } from "@louver/i18n/i18n";

import type { auditLogTextsEn } from "./en.ts";

/** The texts of the audit log. */
export const auditLogTextsDe: Translation<typeof auditLogTextsEn> = {
  allEntries: "Das sind alle Änderungen.",
  allHits: "Das sind alle Änderungen, die zu den Filtern passen.",
  allOlder: "Ältere Änderungen gibt es nicht.",
  anywhere: {
    accessToken: {
      created: "{{person}} hat einen Token erstellt.",
      deleted: "{{person}} hat einen Token gelöscht.",
      limited: {
        full: "{{person}} hat einem Token Lesen und Ändern erlaubt.",
        readOnly: "{{person}} hat einem Token nur Lesen erlaubt.",
      },
    },
    assistant: {
      connected: "{{person}} hat einen Assistenten verbunden.",
      disconnected: "{{person}} hat einen Assistenten getrennt.",
      limited: {
        full: "{{person}} hat einem Assistenten Lesen und Ändern erlaubt.",
        readOnly: "{{person}} hat einem Assistenten nur Lesen erlaubt.",
      },
    },
    auditLog: {
      timesSet:
        "{{person}} hat geändert, wie lange Einträge bleiben. Anmeldungen: {{signIns}}, alle anderen: {{others}}.",
    },
    mailBrand: {
      saved: "{{person}} hat den Namen oder das Logo in den Mails geändert.",
    },
    project: {
      created: "{{person}} hat <theProject/> angelegt.",
      deleted: "{{person}} hat <theProject/> gelöscht.",
      renamed: "{{person}} hat <theProject/> umbenannt.",
    },
    user: {
      backupCodesRenewed:
        "{{person}} hat neue Ersatzcodes für das eigene Konto erstellt.",
      created: "{{person}} hat <user/> ein Konto angelegt.",
      ownerSet: {
        given: "{{person}} hat <user/> die Rolle Owner gegeben.",
        taken: "{{person}} hat <user/> die Rolle Owner entzogen.",
      },
      passwordChanged: "{{person}} hat das eigene Passwort geändert.",
      passwordLinkCreated:
        "{{person}} hat <user/> einen Link für ein neues Passwort erstellt.",
      passwordLinkUsed:
        "{{person}} hat über einen Link ein neues Passwort gesetzt.",
      dataRequested:
        "{{person}} hat die Daten angefordert, die Louver über <user/> speichert.",
      nameRemoved:
        "{{person}} hat den Namen von <user/> aus dem Protokoll genommen.",
      removed: "{{person}} hat <theUser/> aus dieser Installation entfernt.",
      renamed: "{{person}} hat den Namen von <user/> geändert.",
      renamedSelf: "{{person}} hat den eigenen Namen geändert.",
      signedIn: {
        appCode:
          "{{person}} hat sich mit dem Passwort und einem Code aus der Authenticator-App angemeldet.",
        backupCode:
          "{{person}} hat sich mit dem Passwort und einem Ersatzcode angemeldet.",
        password: "{{person}} hat sich mit dem Passwort angemeldet.",
      },
      twoFactorSet: {
        off: "{{person}} hat die Zwei-Faktor-Authentifizierung für das eigene Konto ausgeschaltet.",
        on: "{{person}} hat die Zwei-Faktor-Authentifizierung für das eigene Konto eingeschaltet.",
        removed:
          "{{person}} hat die Zwei-Faktor-Authentifizierung für <user/> ausgeschaltet.",
      },
    },
  },
  empty: {
    lead: "Hier steht jede Änderung an Flags, Segmenten, Umgebungen, SDK-Keys und Mitgliedern, mit Person und Uhrzeit.",
    title: "Noch keine Änderung",
  },
  entries: "Änderungen",
  failed: "Die älteren Änderungen konnten nicht geladen werden.",
  filter: {
    about: "Thema",
    env: "Umgebung",
    full: "Ein Filter nimmt höchstens {{count}} Werte an.",
    person: "Person",
    show: "Änderungen zeigen",
    title: "Filtern",
  },
  installation: {
    attribute: {
      deleted:
        "{{person}} hat <project/> das Attribut <attribute/> von <kind/> gelöscht.",
      entered:
        "{{person}} hat <project/> das Attribut <attribute/> von <kind/> eingetragen.",
    },
    contextKey: {
      deleted:
        "{{person}} hat <project/> einen Schlüssel gelöscht. Dabei geändert: Flags: {{flags}}, Segmente: {{segments}}, ältere Stände: {{olderVersions}}.",
    },
    environment: {
      adminsOnlySet: {
        off: "{{person}} lässt <project/> in <environment/> wieder alle Editoren etwas ändern.",
        on: "{{person}} lässt <project/> in <environment/> nur noch Admins etwas ändern.",
      },
      created: "{{person}} hat <project/> <theEnvironment/> angelegt.",
      deleted: "{{person}} hat <project/> <theEnvironment/> gelöscht.",
      renamed: "{{person}} hat <project/> <theEnvironment/> umbenannt.",
    },
    flag: {
      created: "{{person}} hat <project/> <theFlag/> angelegt.",
      deleted: "{{person}} hat <project/> <theFlag/> gelöscht.",
      updated: "{{person}} hat <project/> die Angaben von <flag/> geändert.",
    },
    flagConfig: {
      saved:
        "{{person}} hat <project/> die Regeln von <flag/> in <environment/> geändert.",
    },
    member: {
      removed: "{{person}} hat <user/> die Rolle <project/> entzogen.",
      set: "{{person}} hat <user/> <project/> die Rolle <role/> gegeben.",
    },
    sdkKey: {
      created: {
        client:
          "{{person}} hat <project/> den Client-SDK-Key <characters/> in <environment/> erstellt.",
        server:
          "{{person}} hat <project/> den Server-SDK-Key <characters/> in <environment/> erstellt.",
        unknown:
          "{{person}} hat <project/> einen SDK-Key in <environment/> erstellt.",
      },
      deleted: {
        client:
          "{{person}} hat <project/> den Client-SDK-Key <characters/> in <environment/> gelöscht.",
        server:
          "{{person}} hat <project/> den Server-SDK-Key <characters/> in <environment/> gelöscht.",
        unknown:
          "{{person}} hat <project/> einen SDK-Key in <environment/> gelöscht.",
      },
    },
    segment: {
      created: "{{person}} hat <project/> <theSegment/> angelegt.",
      deleted: "{{person}} hat <project/> <theSegment/> gelöscht.",
      updated: "{{person}} hat <project/> die Angaben von <segment/> geändert.",
    },
    segmentConfig: {
      saved:
        "{{person}} hat <project/> geändert, wer in <environment/> zu <segment/> gehört.",
    },
  },
  lead: "Hier steht, wer wann was geändert hat. Was ein Assistent oder ein Token ändert, steht unter dem Namen der Person dahinter.",
  missing: {
    lead: "In diesem Protokoll gibt es unter dieser Adresse keine Änderung. Vielleicht war sie so alt, dass Louver sie gelöscht hat.",
    title: "Änderung nicht gefunden",
  },
  more: "Ältere zeigen",
  newer_one: "{{count}} neue Änderung zeigen",
  newer_other: "{{count}} neue Änderungen zeigen",
  newerShort_one: "{{count}} neue",
  newerShort_other: "{{count}} neue",
  newest: "Die neuesten Änderungen zeigen",
  noHits: {
    lead: "Keine Änderung passt zu diesen Filtern.",
    reset: "Filter entfernen",
    title: "Keine Änderung gefunden",
  },
  part: {
    environment: {
      gone: "einer gelöschten Umgebung",
      unknown: "einer Umgebung",
    },
    flag: { gone: "einem gelöschten Flag", unknown: "einem Flag" },
    person: {
      gone: "Eine entfernte Person",
      nobody: "Der Server oder eine App",
      removed: "{{name}} (entfernt)",
      unknown: "Eine Person",
    },
    project: {
      gone: "in einem gelöschten Projekt",
      named: "im Projekt <name/>",
      unknown: "in einem Projekt",
    },
    segment: { gone: "einem gelöschten Segment", unknown: "einem Segment" },
    theEnvironment: {
      gone: "eine gelöschte Umgebung",
      named: "die Umgebung <name/>",
      unknown: "eine Umgebung",
    },
    theFlag: {
      gone: "ein gelöschtes Flag",
      named: "das Flag <name/>",
      unknown: "ein Flag",
    },
    theProject: {
      gone: "ein gelöschtes Projekt",
      named: "das Projekt <name/>",
      unknown: "ein Projekt",
    },
    theSegment: {
      gone: "ein gelöschtes Segment",
      named: "das Segment <name/>",
      unknown: "ein Segment",
    },
    theUser: {
      gone: "eine entfernte Person",
      unknown: "eine Person",
    },
    user: {
      gone: "einer entfernten Person",
      unknown: "einer Person",
    },
  },
  project: {
    attribute: {
      deleted: "{{person}} hat das Attribut <attribute/> von <kind/> gelöscht.",
      entered:
        "{{person}} hat das Attribut <attribute/> von <kind/> eingetragen.",
    },
    contextKey: {
      deleted:
        "{{person}} hat einen Schlüssel gelöscht. Dabei geändert: Flags: {{flags}}, Segmente: {{segments}}, ältere Stände: {{olderVersions}}.",
    },
    environment: {
      adminsOnlySet: {
        off: "{{person}} lässt in <environment/> wieder alle Editoren etwas ändern.",
        on: "{{person}} lässt in <environment/> nur noch Admins etwas ändern.",
      },
      created: "{{person}} hat <theEnvironment/> angelegt.",
      deleted: "{{person}} hat <theEnvironment/> gelöscht.",
      renamed: "{{person}} hat <theEnvironment/> umbenannt.",
    },
    flag: {
      created: "{{person}} hat <theFlag/> angelegt.",
      deleted: "{{person}} hat <theFlag/> gelöscht.",
      updated: "{{person}} hat die Angaben von <flag/> geändert.",
    },
    flagConfig: {
      saved:
        "{{person}} hat die Regeln von <flag/> in <environment/> geändert.",
    },
    member: {
      removed: "{{person}} hat <user/> die Rolle in diesem Projekt entzogen.",
      set: "{{person}} hat <user/> in diesem Projekt die Rolle <role/> gegeben.",
    },
    sdkKey: {
      created: {
        client:
          "{{person}} hat den Client-SDK-Key <characters/> in <environment/> erstellt.",
        server:
          "{{person}} hat den Server-SDK-Key <characters/> in <environment/> erstellt.",
        unknown: "{{person}} hat einen SDK-Key in <environment/> erstellt.",
      },
      deleted: {
        client:
          "{{person}} hat den Client-SDK-Key <characters/> in <environment/> gelöscht.",
        server:
          "{{person}} hat den Server-SDK-Key <characters/> in <environment/> gelöscht.",
        unknown: "{{person}} hat einen SDK-Key in <environment/> gelöscht.",
      },
    },
    segment: {
      created: "{{person}} hat <theSegment/> angelegt.",
      deleted: "{{person}} hat <theSegment/> gelöscht.",
      updated: "{{person}} hat die Angaben von <segment/> geändert.",
    },
    segmentConfig: {
      saved:
        "{{person}} hat geändert, wer in <environment/> zu <segment/> gehört.",
    },
  },
  removedPerson: "Entfernte Person",
  role: { admin: "Admin", editor: "Editor", viewer: "Viewer" },
  shown_one: "{{count}} Änderung zu sehen",
  shown_other: "{{count}} Änderungen zu sehen",
  subject: {
    accessToken: "Tokens",
    assistant: "Assistenten",
    attribute: "Attribute",
    auditLog: "Protokoll",
    environment: "Umgebungen",
    flag: "Flags",
    mail: "Mails",
    member: "Mitglieder",
    project: "Projekt",
    sdkKey: "SDK-Keys",
    segment: "Segmente",
    signIn: "Anmeldungen",
    user: "Nutzer",
  },
  takeOut: {
    action: "Namen herausnehmen",
    actionFor: "Namen herausnehmen: {{name}}",
    question:
      "Die Einträge bleiben, aber ohne den Namen. Das lässt sich nicht rückgängig machen. Auch was jemand geschrieben hat, bleibt, zum Beispiel ein Name in einer Beschreibung.",
    title: "Den Namen {{name}} aus dem Protokoll nehmen?",
  },
  title: "Protokoll",
  today: "Heute, {{day}}",
  yesterday: "Gestern, {{day}}",
};
