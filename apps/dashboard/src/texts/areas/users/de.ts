import type { Translation } from "@louver/i18n/i18n";

import type { usersTextsEn } from "./en.ts";

/** The texts for the people who can sign in. */
export const usersTextsDe: Translation<typeof usersTextsEn> = {
  actions: "Aktionen",
  actionsFor: "Aktionen für {{name}}",
  all: "Alle Nutzer",
  invited: "Eingeladen",
  lead: "Alle, die sich bei dieser Installation anmelden können. Diese Seite sehen nur Owner.",
  moreRoles: "{{count}} weitere",
  noProject: "Noch kein Projekt",
  off: "Aus",
  on: "An",
  onlyOwner:
    "Nur {{name}} kann sich als Owner anmelden. Mach zuerst jemand anderen zum Owner, wenn du dieses Konto oder die Owner-Rechte entfernen willst. Eingeladene zählen, sobald sie ein Passwort gesetzt haben.",
  owner: "Owner",
  person: "Person",
  rights: "Rechte",
  since: "Seit",
  title: "Nutzer",
  twoFactor: "Zwei-Faktor",
  unchanged: "Für {{name}} hat sich nichts geändert.",
  unanswered:
    "Louver hat nicht geantwortet. Die Änderung bei {{name}} ist vielleicht trotzdem angekommen.",
  you: "{{name}} (du)",
  download: {
    about:
      "Was Louver über diese Person speichert. Nicht in dieser Datei: Passwörter, Codes und die Tokens selbst, weil man sich damit anmelden kann. Auch nicht darin: die Logs und Sicherungen des Servers, wie oft jemand von einer Adresse aus versucht hat, sich anzumelden, und was Menschen in Texte geschrieben haben, zum Beispiel ein Name in der Beschreibung eines Flags. Andere Menschen haben hier keine Namen.",
    action: "Daten herunterladen",
    question:
      "Du bekommst eine Datei mit dem, was Louver über {{name}} speichert, zum Beispiel Rollen, die Namen von Tokens und Einträge im Protokoll. Im Protokoll steht dann, dass du sie angefordert hast.",
    title: "Die Daten von {{name}} herunterladen?",
  },
  giveOwner: {
    action: "Zum Owner machen",
    done: "{{name}} ist jetzt Owner.",
    question:
      "Owner können in allen Projekten alles ändern sowie Nutzer einladen und entfernen.",
    title: "{{name}} zum Owner machen?",
  },
  invite: {
    close: "Schließen",
    emailMissing: "Gib eine E-Mail ein.",
    emailTaken: "Mit dieser E-Mail gibt es schon ein Konto.",
    invited: "{{name}} ist eingeladen.",
    invitedOwner: "{{name}} ist eingeladen und sieht alle Projekte.",
    lead: "Du bekommst einen Link, mit dem die Person ein Passwort festlegt.",
    members: "Mitglieder von {{project}}",
    nameMissing: "Gib einen Namen ein.",
    nameTooLong: "Höchstens 100 Zeichen.",
    nextStep:
      "Nächster Schritt: Gib {{name}} eine Rolle in einem Projekt. Bis dahin sieht {{name}} kein Projekt.",
    open: "Nutzer einladen",
    ownerHint:
      "kann in allen Projekten alles ändern sowie Nutzer einladen und entfernen",
    projectFor: "Projekt für {{name}}",
    submit: "Link erstellen",
  },
  link: {
    action: "Link für ein neues Passwort",
    alsoMailed:
      "Louver schickt den Link an {{email}}. Kommt dort nichts an, gib ihn selbst weiter. Du siehst ihn nur jetzt. Er gilt einmal, bis {{date}}.",
    label: "Link",
    mailed: "Einladung für {{name}}",
    onlyNow:
      "Schick ihn selbst weiter. Du siehst ihn nur jetzt. Er gilt einmal, bis {{date}}.",
    question:
      "Das alte Passwort gilt, bis {{name}} mit dem Link ein neues setzt. Dann enden alle Sitzungen und Tokens von {{name}}, und alle Assistenten werden getrennt.",
    ready: "Gib {{name}} diesen Link",
    sent: "Neues Passwort für {{name}}",
    title: "Link für {{name}} erstellen?",
  },
  list: {
    countOf_one: "{{shown}} von {{count}} Nutzer",
    countOf_other: "{{shown}} von {{count}} Nutzern",
    more: "Mehr Nutzer zeigen",
    mostShown:
      "Die Liste endet nach {{rows}} Nutzern. Die übrigen findest du mit der Suche.",
    noHits: "„{{query}}“ steht in keinem Namen und in keiner E-Mail.",
    noHitsTitle: "Kein Nutzer gefunden",
    search: "Nutzer suchen",
  },
  problem: {
    forbidden: "Das können nur Owner.",
    gone: "Dieses Konto gibt es nicht mehr.",
    lastOwner:
      "Sonst kann sich kein Owner anmelden. Mach zuerst jemand anderen zum Owner, oder warte, bis ein eingeladener Owner ein Passwort gesetzt hat.",
    unavailable:
      "Louver hat nicht geantwortet. Vielleicht hat es trotzdem geklappt. Sieh nach, bevor du es noch einmal versuchst.",
  },
  remove: {
    action: "Entfernen",
    done: "{{name}} ist entfernt.",
    name: "Auch den Namen aus dem Protokoll nehmen",
    nameHint:
      "Die Einträge bleiben, aber ohne den Namen. Das lässt sich nicht rückgängig machen. Auch was jemand geschrieben hat, bleibt, zum Beispiel ein Name in einer Beschreibung.",
    ownQuestion:
      "Du wirst sofort abgemeldet, und deine Tokens, Assistenten und Rollen sind weg. Was du geändert hast, bleibt im Verlauf. Nur ein Owner kann dich wieder einladen.",
    ownTitle: "Dein eigenes Konto entfernen?",
    question:
      "Alle Sitzungen, Tokens, Assistenten und Rollen von {{name}} sind sofort weg. Was {{name}} geändert hat, bleibt im Verlauf.",
    title: "{{name}} entfernen?",
  },
  removeTwoFactor: {
    action: "Zwei-Faktor-Authentifizierung ausschalten",
    confirm: "Ausschalten",
    done: "Die Zwei-Faktor-Authentifizierung von {{name}} ist aus.",
    question:
      "Dann reicht das Passwort, um sich als {{name}} anzumelden. Mach das nur, wenn {{name}} das Handy und die Ersatzcodes verloren hat, und stell sicher, dass wirklich {{name}} dich darum bittet.",
    title: "Zwei-Faktor-Authentifizierung für {{name}} ausschalten?",
  },
  roleIn: {
    admin: "Admin in {{project}}",
    editor: "Editor in {{project}}",
    viewer: "Viewer in {{project}}",
  },
  takeOwner: {
    action: "Owner-Rechte entziehen",
    done: "{{name}} ist kein Owner mehr.",
    ownQuestion:
      "Du behältst nur deine Rollen in Projekten und siehst diese Seite nicht mehr. Nur ein anderer Owner kann dir die Rechte zurückgeben.",
    ownTitle: "Deine Owner-Rechte abgeben?",
    question: "{{name}} behält nur die Rollen in Projekten.",
    title: "{{name}} die Owner-Rechte entziehen?",
  },
};
