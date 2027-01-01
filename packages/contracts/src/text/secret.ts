import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

/** How each kind of secret begins. 43 random characters follow. */
export const secretPrefixes = {
  client: "louver_client_",
  server: "louver_server_",
  token: "louver_token_",
} as const;

/** The kinds of secrets that Louver makes. */
export type SecretKind = keyof typeof secretPrefixes;

const beginning = `(?:${Arr.join(Record.values(secretPrefixes), "|")})`;
const begins = `${beginning}(?!${beginning})(?=[\\w-]{0,42}[A-Z])`;

const endOfWhole = new RegExp(`(?<=${begins}[\\w-]{39})[\\w-]{4}`, "u");

const startOfPart = new RegExp(`${begins}(?=[\\w-]{20})`, "u");

/**
 * A text for a search or an address, without the secrets of Louver. A whole secret becomes its last
 * four characters, which Louver shows in its lists. A part of one becomes its beginning, such as
 * `louver_server_`. The rest of the text goes away too, because it comes from the place where the
 * person copied the secret. Every other text stays as it is, also `louver_server_` and a name after
 * it: a text counts as a secret only with an upper-case letter in it. About one secret in 5.7 billion
 * has none.
 */
export const withoutSecrets = (text: string) =>
  Option.firstSomeOf([
    Str.match(endOfWhole)(text),
    Str.match(startOfPart)(text),
  ]).pipe(Option.match({ onNone: () => text, onSome: ([kept]) => kept }));

const refusal = "a secret is not allowed here";

/** Refuses a text that has a secret of Louver, or a part of one. */
export const hasNoSecret = Schema.makeFilter<string>(
  (text) => withoutSecrets(text) === text || refusal
);

/** Refuses a text that has a whole secret of Louver. It is for a value that somebody picks, such as a tag, which can look like a part of a secret. */
export const hasNoWholeSecret = Schema.makeFilter<string>(
  (text) => !endOfWhole.test(text) || refusal
);
