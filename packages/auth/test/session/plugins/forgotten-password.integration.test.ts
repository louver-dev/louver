import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { eq } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, join, newUser, openBrowser } from "#test/setup/installation.ts";
import { Inbox, linkIn } from "#test/setup/mails/inbox.ts";

const badRequest = HttpStatus.fromLiteral("BadRequest");
const ok = HttpStatus.fromLiteral("Ok");
const tooMany = HttpStatus.fromLiteral("TooManyRequests");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const linkMail = "New password for Louver";

const oneSecret = Redacted.make("a good password from a link");
const otherSecret = Redacted.make("a good password from another link");

const inGerman = { "accept-language": "de-AT,de;q=0.9,en;q=0.8" };

const passFiveMinutes = Effect.gen(function* () {
  const db = yield* Database;
  const { verifications } = yield* AuthTables;
  const isClaim = eq(verifications.value, "claimed");

  const claims = yield* db
    .select({ expiresAt: verifications.expiresAt, id: verifications.id })
    .from(verifications)
    .where(isClaim);

  yield* Effect.forEach(
    claims,
    ({ expiresAt, id }) =>
      db
        .update(verifications)
        .set({
          expiresAt: DateTime.fromDateUnsafe(expiresAt).pipe(
            DateTime.subtract({ minutes: 5 }),
            DateTime.toDate
          ),
        })
        .where(eq(verifications.id, id)),
    { concurrency: 1 }
  );
});

const Services = Layer.provideMerge(AuthTables.layer, Inbox.layer);

onEachDatabase(Services, (it) => {
  it.effect("a user who forgot the password sets a new one", () =>
    Effect.gen(function* () {
      const { nextMail } = yield* Inbox;
      const { get, user } = yield* join();
      const { email } = user;
      const browser = yield* openBrowser(inGerman);

      yield* browser.askForLink(Str.toUpperCase(email));

      const mail = yield* nextMail("Neues Passwort für Louver");

      yield* browser.setPassword(linkIn(mail), oneSecret);

      const news = yield* nextMail("Dein Passwort für Louver wurde geändert");

      const statuses = yield* Effect.all(
        [
          get("/list-sessions"),
          browser.signIn(email),
          browser.signIn(email, oneSecret),
        ],
        { concurrency: 1 }
      );

      assert.strictEqual(mail.to, email);

      assert.strictEqual(news.to, email);

      assert.include(news.text, "/sign-in");

      assert.deepStrictEqual(statuses, [unauthorized, unauthorized, ok]);
    })
  );

  it.effect("a link ends the others when it is used, and not before", () =>
    Effect.gen(function* () {
      const { nextMail } = yield* Inbox;
      const { createLink } = yield* Owner;
      const { user } = yield* join();
      const { email, id } = user;
      const browser = yield* openBrowser();
      const fromOwner = yield* createLink(id);

      yield* nextMail(linkMail);

      yield* browser.askForLink(email);

      const mail = yield* nextMail(linkMail);

      const statuses = yield* Effect.all(
        [
          browser.setPassword(fromOwner, oneSecret),
          browser.setPassword(linkIn(mail), otherSecret),
          browser.signIn(email, oneSecret),
        ],
        { concurrency: 1 }
      );

      yield* nextMail("Your password for Louver changed");

      assert.deepStrictEqual(statuses, [ok, badRequest, ok]);
    })
  );

  it.effect("a user hears of a new password, but not of the first one", () =>
    Effect.gen(function* () {
      const { nextMail } = yield* Inbox;

      yield* join();

      const { changePassword, user } = yield* join();

      yield* changePassword();

      const { to } = yield* nextMail("Your password for Louver changed");

      assert.strictEqual(to, user.email);
    })
  );

  it.effect("a user gets one mail in five minutes", () =>
    Effect.gen(function* () {
      const { nextMail } = yield* Inbox;
      const { user } = yield* join();
      const { user: other } = yield* join();
      const { askForLink } = yield* openBrowser();

      yield* Effect.forEach(
        [user, user, other],
        ({ email }) => askForLink(email),
        { concurrency: 1 }
      );

      const { to: first } = yield* nextMail(linkMail);
      const { to: second } = yield* nextMail(linkMail);

      yield* passFiveMinutes;

      const { askForLink: askLater } = yield* openBrowser();

      yield* askLater(user.email);

      const { to: third } = yield* nextMail(linkMail);

      assert.deepStrictEqual(
        [first, second, third],
        [user.email, other.email, user.email]
      );
    })
  );

  it.effect("nobody learns who has an account", () =>
    Effect.gen(function* () {
      const { nextMail } = yield* Inbox;
      const { user } = yield* join();
      const { email: unknown } = yield* newUser;
      const { client } = yield* openBrowser();

      const answerTo = Effect.fnUntraced(function* (email: string) {
        const { headers, status, text } = yield* client.post(
          "/louver/auth/request-password-link",
          { body: HttpBody.jsonUnsafe({ email }) }
        );

        return { status, text: yield* text, type: headers["content-type"] };
      });

      const forUnknown = yield* answerTo(unknown);

      const [untilMail, forUser] = yield* answerTo(user.email).pipe(
        Effect.tap(nextMail(linkMail)),
        Effect.timed
      );

      assert.deepStrictEqual(forUser, forUnknown);

      assert.isAtLeast(Duration.toMillis(untilMail), 1000);
    })
  );

  it.effect("a client can ask three times in a minute", () =>
    Effect.gen(function* () {
      const { askForLink } = yield* openBrowser();

      const statuses = yield* Effect.replicateEffect(
        newUser.pipe(Effect.flatMap(({ email }) => askForLink(email))),
        4
      );

      assert.deepStrictEqual(statuses, [ok, ok, ok, tooMany]);
    })
  );
});
