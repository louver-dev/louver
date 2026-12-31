import type { LanguageSchema } from "@louver/contracts/user/language";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { eq, isNotNull, lte, ne, sql } from "drizzle-orm";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { AuthTables } from "#auth/auth-tables.ts";

/** A mail that has to go out. Without a link, it says that the password changed. */
export interface NewMail {
  readonly language: typeof LanguageSchema.Type;
  readonly linkId?: string;
  readonly userId: UserId;
}

const pauses: readonly Duration.Input[] = [
  "1 minute",
  "4 minutes",
  "15 minutes",
  "1 hour",
];

/**
 * The mails in the database. `take` gives one that is due. It is due again at `nextTry`, unless you
 * remove or `hold` it before. `nextTime` is when the first mail is due.
 *
 * `settings` changes with the settings for the mail server. The mails that failed with other settings are
 * due at once, and those are the only mails that `hold` does not keep back.
 */
export const waitingMails = Effect.fnUntraced(function* (settings: string) {
  const db = yield* Database;
  const { mails } = yield* AuthTables;
  const { uuidV7 } = yield* SecureRandom.SecureRandom;
  const start = yield* DateTime.nowAsDate;

  yield* db
    .update(mails)
    .set({ attempts: 0, dueAt: start })
    .where(ne(mails.triedWith, settings))
    .pipe(Effect.orDie);

  return {
    add: Effect.fnUntraced(function* (mail: NewMail) {
      const id = yield* uuidV7();
      const now = yield* DateTime.nowAsDate;

      yield* db
        .insert(mails)
        .values({ ...mail, attempts: 0, createdAt: now, dueAt: now, id })
        .pipe(Effect.orDie);
    }),

    nextTime: db
      .select({ dueAt: mails.dueAt })
      .from(mails)
      .where(isNotNull(mails.dueAt))
      .orderBy(mails.dueAt)
      .limit(1)
      .pipe(
        Effect.map(([mail]) => Option.fromNullishOr(mail?.dueAt)),
        Effect.orDie
      ),

    hold: (id: string) =>
      db
        .update(mails)
        .set({ dueAt: sql`null` })
        .where(eq(mails.id, id))
        .pipe(Effect.orDie),

    remove: (id: string) =>
      db.delete(mails).where(eq(mails.id, id)).pipe(Effect.orDie),

    take: db.transaction(
      Effect.gen(function* () {
        const now = yield* DateTime.now;

        const [mail] = yield* db
          .select()
          .from(mails)
          .where(lte(mails.dueAt, DateTime.toDate(now)))
          .orderBy(mails.dueAt, mails.id)
          .limit(1);

        if (mail === undefined) {
          return Option.none();
        }

        const { attempts, id } = mail;

        const nextTry = DateTime.addDuration(
          now,
          pauses[attempts] ?? "4 hours"
        );

        yield* db
          .update(mails)
          .set({
            attempts: attempts + 1,
            dueAt: DateTime.toDate(nextTry),
            triedWith: settings,
          })
          .where(eq(mails.id, id));

        return Option.some({ ...mail, nextTry });
      })
    ),
  };
});
