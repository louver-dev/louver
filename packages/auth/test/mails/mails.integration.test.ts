import { assert } from "@effect/vitest";
import { AuthSecret } from "@louver/auth/auth-secret";
import { Mails } from "@louver/auth/mails";
import { Database } from "@louver/db/database";
import { MailFailed } from "@louver/mail/mail-failed";
import { onEachDatabase } from "@louver/server/test-databases";
import { eq, isNotNull, sql } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, join, newUser, openBrowser } from "#test/setup/installation.ts";
import { Log } from "#test/setup/log.ts";
import { MailServer } from "#test/setup/mails/mail-server.ts";
import { Server } from "#test/setup/node.ts";
import { baseUrl, servicesWith } from "#test/setup/services.ts";

const Sending = Mails.layer({ baseUrl, wakeAt: () => Effect.void });

const settings = "smtps://louver:my-password@mail.example.com";

const Services = Owner.layer.pipe(
  Layer.provideMerge(Server),
  Layer.provideMerge(
    servicesWith(Sending.pipe(Layer.provide(MailServer.mailer(settings))))
  ),
  Layer.provideMerge(MailServer.layer),
  Layer.provideMerge(Log.layer)
);

const OtherSecret = Sending.pipe(
  Layer.provide(MailServer.mailer()),
  Layer.provide(AuthSecret.layer(Redacted.make(Str.repeat("b", 32)))),
  Layer.fresh
);

const ok = HttpStatus.fromLiteral("Ok");

const inviteInGerman = Effect.gen(function* () {
  const { rpc } = yield* Owner;
  const user = yield* newUser;

  return yield* rpc("users.create", { ...user, language: "de", owner: false });
});

onEachDatabase(Services, (it) => {
  it.effect("an invited user signs in with the link from the mail", () =>
    Effect.gen(function* () {
      const { sendDue } = yield* Mails;
      const { answer, received } = yield* MailServer;
      const { setPassword, signIn } = yield* openBrowser();
      const { isMailed, link, user } = yield* inviteInGerman;

      yield* answer(Effect.void);

      yield* sendDue;

      const mail = yield* Queue.take(received);
      const [href = ""] = /http\S+/u.exec(mail.text) ?? [];
      const { hash, origin, pathname } = new URL(href);

      const token = Redacted.make(Str.slice(1)(hash));

      yield* setPassword({ ...link, token });

      const status = yield* signIn(user.email);

      assert.isTrue(isMailed);

      assert.strictEqual(mail.to, user.email);

      assert.strictEqual(mail.subject, "Deine Einladung zu Louver");

      assert.include(mail.html, href);

      assert.strictEqual(`${origin}${pathname}`, `${baseUrl}/set-password`);

      assert.strictEqual(status, ok);
    })
  );

  it.effect("the log says why a mail did not arrive, but not to whom", () =>
    Effect.gen(function* () {
      const lines = yield* Log;
      const { sendDue } = yield* Mails;
      const { answer } = yield* MailServer;
      const { user: first } = yield* inviteInGerman;
      const { user: second } = yield* inviteInGerman;
      const { user: third } = yield* inviteInGerman;

      yield* answer(new MailFailed({ isFinal: true, reason: "No mailbox." }));

      yield* answer(new MailFailed({ isFinal: false, reason: "Too busy." }));

      yield* answer(Effect.die("A bug."));

      yield* sendDue;

      const log = Arr.join(lines, "\n");

      assert.include(log, "No mailbox.");

      assert.include(log, "Too busy.");

      assert.include(log, "A bug.");

      assert.notInclude(log, first.email);

      assert.notInclude(log, second.email);

      assert.notInclude(log, third.email);
    })
  );

  it.effect("the database keeps no password of the mail server", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { mails } = yield* AuthTables;
      const { sendDue } = yield* Mails;
      const { answer } = yield* MailServer;

      yield* inviteInGerman;

      yield* answer(new MailFailed({ isFinal: false, reason: "Too busy." }));

      yield* sendDue;

      const triedWith = yield* db
        .select({ text: sql<string>`${mails.triedWith}` })
        .from(mails)
        .where(isNotNull(mails.triedWith));

      assert.isNotEmpty(triedWith);

      assert.isFalse(
        Arr.some(triedWith, ({ text }) => Str.includes("my-password")(text))
      );
    }).pipe(Effect.provide(AuthTables.layer))
  );

  it.effect.each([
    { days: 2, sent: 1 },
    { days: 4, sent: 0 },
  ])(
    "news of a password that changed $days days ago: $sent",
    ({ days, sent }) =>
      Effect.gen(function* () {
        const db = yield* Database;
        const { mails } = yield* AuthTables;
        const { sendDue } = yield* Mails;
        const { answer, received } = yield* MailServer;
        const { changePassword, user } = yield* join();
        const now = yield* DateTime.now;

        yield* db.delete(mails).where(eq(mails.userId, user.id));

        yield* changePassword();

        yield* db
          .update(mails)
          .set({
            createdAt: now.pipe(DateTime.subtract({ days }), DateTime.toDate),
          })
          .where(eq(mails.userId, user.id));

        yield* Queue.clear(received);

        yield* answer(Effect.void);

        yield* sendDue;

        const left = yield* db.$count(mails, eq(mails.userId, user.id));
        const news = yield* Queue.clear(received);

        assert.strictEqual(
          Arr.countBy(news, ({ to }) => to === user.email),
          sent
        );

        assert.strictEqual(left, 0);
      }).pipe(Effect.provide(AuthTables.layer))
  );

  it.effect("a new AUTH_SECRET sends no link that cannot work", () =>
    Effect.gen(function* () {
      const lines = yield* Log;
      const { received } = yield* MailServer;

      yield* inviteInGerman;

      yield* Queue.clear(received);

      yield* Mails.pipe(
        Effect.flatMap(({ sendDue }) => sendDue),
        Effect.provide(OtherSecret)
      );

      const mails = yield* Queue.size(received);

      assert.strictEqual(mails, 0);

      assert.include(Arr.join(lines, "\n"), "The link does not work any more.");
    })
  );
});
