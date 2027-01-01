import type { LanguageSchema } from "@louver/contracts/user/language";
import type { Letter } from "@louver/mail/letter";
import * as DateTime from "effect/DateTime";

interface Facts {
  readonly brand: string;
  readonly host: string;
  readonly name: string;
  readonly time: string;
}

const texts = {
  de: {
    invitation: ({ brand, host, name, time }: Facts) => ({
      label: "Passwort festlegen",
      note: `Der Link funktioniert einmal, bis zum ${time}. Wenn du diese Mail nicht erwartest, ignoriere sie.`,
      paragraphs: [
        `Du hast jetzt ein Konto bei ${brand} auf ${host}. Lege ein Passwort fest, dann kannst du dich anmelden.`,
      ],
      subject: `Deine Einladung zu ${brand}`,
      title: `Hallo ${name}`,
    }),
    newLink: ({ brand, host, name, time }: Facts) => ({
      label: "Neues Passwort festlegen",
      note: `Der Link funktioniert einmal, bis zum ${time}. Wenn du kein neues Passwort brauchst, ignoriere diese Mail. Dein altes gilt weiter.`,
      paragraphs: [
        `Mit diesem Link legst du ein neues Passwort für dein Konto bei ${brand} auf ${host} fest.`,
      ],
      subject: `Neues Passwort für ${brand}`,
      title: `Hallo ${name}`,
    }),
    passwordChanged: ({ brand, host, name, time }: Facts) => ({
      label: "Zur Anmeldung",
      note: `${brand} hat alle anderen Browser abgemeldet, alle Assistenten getrennt und alle Zugriffstokens gelöscht.`,
      paragraphs: [
        `Das Passwort für dein Konto bei ${brand} auf ${host} wurde am ${time} geändert.`,
        "Warst du das nicht? Dann klicke auf der Anmeldeseite auf „Passwort vergessen“ und sag einem Owner Bescheid.",
      ],
      subject: `Dein Passwort für ${brand} wurde geändert`,
      title: `Hallo ${name}`,
    }),
    test: ({ brand, host, name, time }: Facts) => ({
      label: `${brand} öffnen`,
      note: `Verschickt am ${time}.`,
      paragraphs: [
        `Diese Testmail kommt von ${brand} auf ${host}. Einladungen und Links für neue Passwörter kommen auf demselben Weg.`,
      ],
      subject: `Testmail von ${brand}`,
      title: `Hallo ${name}`,
    }),
  },
  en: {
    invitation: ({ brand, host, name, time }: Facts) => ({
      label: "Set a password",
      note: `The link works once, until ${time}. If you do not expect this mail, ignore it.`,
      paragraphs: [
        `You now have an account for ${brand} at ${host}. Set a password, and then you can sign in.`,
      ],
      subject: `Your invitation to ${brand}`,
      title: `Hello ${name}`,
    }),
    newLink: ({ brand, host, name, time }: Facts) => ({
      label: "Set a new password",
      note: `The link works once, until ${time}. If you do not need a new password, ignore this mail. Your old one still works.`,
      paragraphs: [
        `With this link, you set a new password for your account for ${brand} at ${host}.`,
      ],
      subject: `New password for ${brand}`,
      title: `Hello ${name}`,
    }),
    passwordChanged: ({ brand, host, name, time }: Facts) => ({
      label: "Go to sign-in",
      note: `${brand} signed out all other browsers, disconnected all assistants and deleted all access tokens.`,
      paragraphs: [
        `The password of your account for ${brand} at ${host} changed on ${time}.`,
        "Was that not you? Then click “Forgot password” on the sign-in page, and tell an owner.",
      ],
      subject: `Your password for ${brand} changed`,
      title: `Hello ${name}`,
    }),
    test: ({ brand, host, name, time }: Facts) => ({
      label: `Open ${brand}`,
      note: `Sent on ${time}.`,
      paragraphs: [
        `This test mail comes from ${brand} at ${host}. Invitations and links for new passwords arrive the same way.`,
      ],
      subject: `Test mail from ${brand}`,
      title: `Hello ${name}`,
    }),
  },
};

/** The letter to a user: the link to their first password, the link to a new one, the news that it changed, or a test. `brand` is the name of the installation. */
export const letterFor = (
  topic: keyof (typeof texts)["en"],
  options: {
    readonly brand: string;
    readonly language: typeof LanguageSchema.Type;
    /** Where the button leads. */
    readonly link: URL;
    readonly name: string;
    /** When the link stops working, when the password changed, or when Louver sent the test. */
    readonly time: Date;
  }
) => {
  const { brand, language, link, name, time } = options;

  const written = DateTime.formatUtc(DateTime.fromDateUnsafe(time), {
    dateStyle: "long",
    locale: language,
    timeStyle: "short",
  });

  const { label, ...text } = texts[language][topic]({
    brand,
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
