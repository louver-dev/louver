import type { LanguageSchema } from "@louver/contracts/user/language";
import type { Letter } from "@louver/mail/letter";
import * as DateTime from "effect/DateTime";

interface Facts {
  readonly host: string;
  readonly name: string;
  readonly time: string;
}

const texts = {
  de: {
    invitation: ({ host, name, time }: Facts) => ({
      label: "Passwort festlegen",
      note: `Der Link funktioniert einmal, bis zum ${time}. Wenn du diese Mail nicht erwartest, ignoriere sie.`,
      paragraphs: [
        `Du hast jetzt ein Konto bei Louver auf ${host}. Lege ein Passwort fest, dann kannst du dich anmelden.`,
      ],
      subject: "Deine Einladung zu Louver",
      title: `Hallo ${name}`,
    }),
    newLink: ({ host, name, time }: Facts) => ({
      label: "Neues Passwort festlegen",
      note: `Der Link funktioniert einmal, bis zum ${time}. Wenn du kein neues Passwort brauchst, ignoriere diese Mail. Dein altes gilt weiter.`,
      paragraphs: [
        `Mit diesem Link legst du ein neues Passwort für dein Konto bei Louver auf ${host} fest.`,
      ],
      subject: "Neues Passwort für Louver",
      title: `Hallo ${name}`,
    }),
    passwordChanged: ({ host, name, time }: Facts) => ({
      label: "Zur Anmeldung",
      note: "Louver hat alle anderen Browser abgemeldet, alle Assistenten getrennt und alle Zugriffstokens gelöscht.",
      paragraphs: [
        `Das Passwort für dein Konto bei Louver auf ${host} wurde am ${time} geändert.`,
        "Warst du das nicht? Dann klicke auf der Anmeldeseite auf „Passwort vergessen“ und sag einem Owner Bescheid.",
      ],
      subject: "Dein Passwort für Louver wurde geändert",
      title: `Hallo ${name}`,
    }),
  },
  en: {
    invitation: ({ host, name, time }: Facts) => ({
      label: "Set a password",
      note: `The link works once, until ${time}. If you do not expect this mail, ignore it.`,
      paragraphs: [
        `You now have an account for Louver at ${host}. Set a password, and then you can sign in.`,
      ],
      subject: "Your invitation to Louver",
      title: `Hello ${name}`,
    }),
    newLink: ({ host, name, time }: Facts) => ({
      label: "Set a new password",
      note: `The link works once, until ${time}. If you do not need a new password, ignore this mail. Your old one still works.`,
      paragraphs: [
        `With this link, you set a new password for your account for Louver at ${host}.`,
      ],
      subject: "New password for Louver",
      title: `Hello ${name}`,
    }),
    passwordChanged: ({ host, name, time }: Facts) => ({
      label: "Go to sign-in",
      note: "Louver signed out all other browsers, disconnected all assistants and deleted all access tokens.",
      paragraphs: [
        `The password of your account for Louver at ${host} changed on ${time}.`,
        "Was that not you? Then click “Forgot password” on the sign-in page, and tell an owner.",
      ],
      subject: "Your password for Louver changed",
      title: `Hello ${name}`,
    }),
  },
};

/** The letter to a user: the link to their first password, the link to a new one, or the news that it changed. */
export const letterFor = (
  topic: keyof (typeof texts)["en"],
  options: {
    readonly language: typeof LanguageSchema.Type;
    /** Where the button leads. */
    readonly link: URL;
    readonly name: string;
    /** When the link stops working, or when the password changed. */
    readonly time: Date;
  }
) => {
  const { language, link, name, time } = options;

  const written = DateTime.formatUtc(DateTime.fromDateUnsafe(time), {
    dateStyle: "long",
    locale: language,
    timeStyle: "short",
  });

  const { label, ...text } = texts[language][topic]({
    name,
    host: link.host,
    time: `${written} UTC`,
  });

  return {
    ...text,
    button: { href: link.href, label },
    language,
  } satisfies Letter;
};
