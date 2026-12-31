import { setPasswordPath } from "@louver/contracts/user/credentials";
import type { LanguageSchema } from "@louver/contracts/user/language";
import { writeLetter } from "@louver/mail/letter";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { PasswordLinks } from "#auth/password-links.ts";

import { invitation } from "./invitation.ts";

/** The user does not need the mail any more. */
export class MailUseless extends Schema.TaggedError<
  MailUseless,
  { readonly brand: unique symbol }
>()("MailUseless", { reason: Schema.String }) {}

/** Writes the mail that brings a link to its user. `baseUrl` is the address of the app in the browser. */
export const mailWriter = Effect.fnUntraced(function* (baseUrl: string) {
  const links = yield* PasswordLinks;

  return Effect.fnUntraced(function* ({
    language,
    linkId,
  }: {
    readonly language: typeof LanguageSchema.Type;
    readonly linkId: string | null;
  }) {
    const found = yield* links.load(linkId ?? "");

    if (Option.isNone(found)) {
      return yield* new MailUseless({
        reason: "The link does not work any more.",
      });
    }

    const { expiresAt, token, user } = found.value;
    const link = new URL(setPasswordPath, baseUrl);

    link.hash = Redacted.value(token);

    const letter = yield* writeLetter(
      invitation({ expiresAt, language, link, name: user.name })
    );

    return { ...letter, to: user.email };
  });
});
