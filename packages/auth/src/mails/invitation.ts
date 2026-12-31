import type { LanguageSchema } from "@louver/contracts/user/language";
import type { Letter } from "@louver/mail/letter";
import * as DateTime from "effect/DateTime";

const texts = {
  de: ({ host, name, until }: Readonly<Record<string, string>>) => ({
    label: "Passwort festlegen",
    note: `Der Link funktioniert einmal, bis zum ${until}. Wenn du diese Mail nicht erwartest, ignoriere sie.`,
    paragraphs: [
      `Du hast jetzt ein Konto bei Louver auf ${host}. Lege ein Passwort fest, dann kannst du dich anmelden.`,
    ],
    subject: "Deine Einladung zu Louver",
    title: `Hallo ${name}`,
  }),
  en: ({ host, name, until }: Readonly<Record<string, string>>) => ({
    label: "Set a password",
    note: `The link works once, until ${until}. If you do not expect this mail, ignore it.`,
    paragraphs: [
      `You now have an account for Louver at ${host}. Set a password, and then you can sign in.`,
    ],
    subject: "Your invitation to Louver",
    title: `Hello ${name}`,
  }),
};

/** The letter with the link where a new user sets their first password. */
export const invitation = (options: {
  readonly expiresAt: Date;
  readonly language: typeof LanguageSchema.Type;
  readonly link: URL;
  readonly name: string;
}) => {
  const { expiresAt, language, link, name } = options;

  const until = DateTime.formatUtc(DateTime.fromDateUnsafe(expiresAt), {
    dateStyle: "long",
    locale: language,
    timeStyle: "short",
  });

  const { label, ...text } = texts[language]({
    host: link.host,
    until: `${until} UTC`,
    name,
  });

  return {
    ...text,
    button: { href: link.href, label },
    language,
  } satisfies Letter;
};
