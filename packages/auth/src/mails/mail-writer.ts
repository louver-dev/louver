import {
  setPasswordPath,
  signInPath,
} from "@louver/contracts/user/credentials";
import type { LanguageSchema } from "@louver/contracts/user/language";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { writeLetter } from "@louver/mail/letter";
import { eq } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { AuthTables } from "#auth/auth-tables.ts";
import { hasPassword } from "#auth/has-password.ts";
import { PasswordLinks } from "#auth/password-links.ts";

import { letterFor } from "./letters.ts";

/** The user does not need the mail any more. */
export class MailUseless extends Schema.TaggedError<
  MailUseless,
  { readonly brand: unique symbol }
>()("MailUseless", { reason: Schema.String }) {}

const useless = (reason: string) => new MailUseless({ reason });

/** Writes the mails to users. A mail without a link says that the password changed. It fails if the user does not need the mail any more. `baseUrl` is the address of the app in the browser. */
export const mailWriter = Effect.fnUntraced(function* (baseUrl: string) {
  const db = yield* Database;
  const { users } = yield* AuthTables;
  const links = yield* PasswordLinks;
  const canSignIn = yield* hasPassword;

  const aboutLink = Effect.fnUntraced(function* (linkId: string) {
    const found = yield* links.load(linkId);

    if (Option.isNone(found)) {
      return yield* useless("The link does not work any more.");
    }

    const { expiresAt, token } = found.value;
    const link = new URL(setPasswordPath, baseUrl);

    link.hash = Redacted.value(token);

    return { link, time: expiresAt };
  });

  const aboutChange = Effect.fnUntraced(function* (changedAt: Date) {
    const now = yield* DateTime.now;

    const lastDay = DateTime.fromDateUnsafe(changedAt).pipe(
      DateTime.add({ days: 3 })
    );

    return yield* DateTime.isGreaterThan(now, lastDay)
      ? useless("It is older than three days.")
      : Effect.succeed({ link: new URL(signInPath, baseUrl), time: changedAt });
  });

  return Effect.fnUntraced(function* (mail: {
    readonly createdAt: Date;
    readonly language: typeof LanguageSchema.Type;
    readonly linkId: string | null;
    readonly userId: UserId;
  }) {
    const { createdAt, language, linkId, userId } = mail;

    const [user] = yield* db
      .select({ canSignIn, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .pipe(Effect.orDie);

    if (user === undefined) {
      return yield* useless("The user is gone.");
    }

    const { email, name } = user;
    const linkTopic = user.canSignIn ? "newLink" : "invitation";

    const letter = yield* writeLetter(
      linkId === null
        ? letterFor("passwordChanged", {
            ...(yield* aboutChange(createdAt)),
            language,
            name,
          })
        : letterFor(linkTopic, {
            ...(yield* aboutLink(linkId)),
            language,
            name,
          })
    );

    return { ...letter, to: email };
  });
});
