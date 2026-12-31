import type { LanguageSchema } from "@louver/contracts/user/language";
import { EmailSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import type { LouverDatabase } from "@louver/db/louver-database";
import type { Secrets } from "@louver/server/secrets";
import type { BetterAuthPlugin } from "better-auth";
import { createAuthEndpoint } from "better-auth/api";
import { eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as FiberSet from "effect/FiberSet";
import * as Schema from "effect/Schema";

import { AuthTables } from "#auth/auth-tables.ts";
import { Mails } from "#auth/mails/mails.ts";
import { requestLanguage } from "#auth/mails/request-language.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { claim } from "#auth/session/claims.ts";

const path = "/request-password-link";
const BodySchema = Schema.Struct({ email: EmailSchema });

/**
 * The Better Auth plugin that mails a link to a user who forgot the password.
 *
 * It answers before it looks for the user, so neither the answer nor its time says who has an
 * account. The rest does not belong to the request: its log is already written by then. A user gets at most one such mail in five minutes, and their earlier links keep working.
 */
export const forgottenPasswordPlugin = Effect.fnUntraced(function* (
  baseUrl: string
) {
  const languageOf = requestLanguage(baseUrl);
  const db = yield* Database;
  const { users } = yield* AuthTables;
  const links = yield* PasswordLinks;
  const mails = yield* Mails;

  const run = yield* FiberSet.makeRuntime<
    AuthTables | LouverDatabase | Secrets
  >();

  const sendLink = Effect.fn("sendPasswordLink")(
    (email: typeof EmailSchema.Type, language: typeof LanguageSchema.Type) =>
      db.transaction(
        Effect.gen(function* () {
          const [user] = yield* db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, email));

          if (
            user === undefined ||
            !(yield* claim(`password-link:${user.id}`, "5 minutes"))
          ) {
            return;
          }

          const { id: linkId } = yield* links.add(user.id);

          yield* mails.add({ language, linkId, userId: user.id });
        })
      )
  );

  return {
    endpoints: {
      requestPasswordLink: createAuthEndpoint(
        path,
        { body: Schema.toStandardSchemaV1(BodySchema), method: "POST" },
        ({ body, headers, json }) => {
          if (mails.isOn) {
            sendLink(body.email, languageOf({ headers })).pipe(
              Effect.delay("1 second"),
              Effect.ignoreCause({ log: "Error" }),
              run
            );
          }

          return json({ isMailed: mails.isOn });
        }
      ),
    },
    id: "louver-forgotten-password",
    rateLimit: [
      { max: 3, pathMatcher: (requested) => requested === path, window: 60 },
    ],
  } satisfies BetterAuthPlugin;
});
