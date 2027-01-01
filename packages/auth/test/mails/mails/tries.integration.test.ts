import { assert } from "@effect/vitest";
import { Mails } from "@louver/auth/mails";
import { Database } from "@louver/db/database";
import { MailFailed } from "@louver/mail/mail-failed";
import { onSqlite } from "@louver/server/test-databases";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { invite } from "#test/setup/installation.ts";
import { MailServer } from "#test/setup/mails/mail-server.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";
import { baseUrl } from "#test/setup/services.ts";

const Services = PasswordLinks.layer.pipe(
  Layer.provideMerge(
    Layer.mergeAll(AuthTables.layer, InstallationWithOwner, MailServer.layer)
  )
);

const minute = 60_000;
const busy = new MailFailed({ isFinal: false, reason: "Busy." });

const testMail = {
  email: "ada@example.com",
  language: "en",
  name: "Ada",
} as const;

const WithoutAlarm = Mails.layer({ baseUrl, wakeAt: () => Effect.void }).pipe(
  Layer.provide(MailServer.mailer()),
  Layer.provideMerge(TestClock.layer())
);

onSqlite(Services, (it) => {
  it.effect("a mail that fails again and again is tried less and less", () =>
    Effect.gen(function* () {
      const { answer, received } = yield* MailServer;
      const links = yield* PasswordLinks;
      const { user } = yield* invite();
      const alarm = yield* Ref.make(0);

      const pauses = yield* Effect.gen(function* () {
        const { add, sendDue } = yield* Mails;
        const { id: linkId } = yield* links.replace(user.id);

        yield* add({ linkId, language: "en", userId: user.id });

        return yield* Effect.replicateEffect(
          Effect.gen(function* () {
            const due = yield* Ref.get(alarm);
            const now = yield* DateTime.now;
            const pause = due - DateTime.toEpochMillis(now);

            yield* TestClock.adjust(pause);

            yield* answer(busy);

            yield* sendDue;

            yield* Queue.take(received);

            return pause / minute;
          }),
          7
        );
      }).pipe(
        Effect.provide(
          Mails.layer({
            baseUrl,
            wakeAt: (time) => Ref.set(alarm, time.getTime()),
          }).pipe(Layer.provide(MailServer.mailer()))
        )
      );

      assert.deepStrictEqual(pauses, [0, 1, 4, 15, 60, 240, 240]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a test mail is tried once", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { mails } = yield* AuthTables;
      const { answer, received } = yield* MailServer;
      const { sendTest } = yield* Mails;
      const before = yield* db.$count(mails);

      yield* answer(busy);

      const failure = yield* Effect.flip(sendTest(testMail));
      const sent = yield* Queue.clear(received);
      const after = yield* db.$count(mails);

      assert.strictEqual(failure, busy);

      assert.strictEqual(sent.length, 1);

      assert.strictEqual(after, before);
    }).pipe(Effect.provide(WithoutAlarm))
  );

  it.effect("a test mail gives up after 25 seconds", () =>
    Effect.gen(function* () {
      const { received } = yield* MailServer;
      const { sendTest } = yield* Mails;

      const sending = yield* sendTest(testMail).pipe(
        Effect.flip,
        Effect.forkChild
      );

      yield* Queue.take(received);

      yield* TestClock.adjust("24 seconds");

      const early = sending.pollUnsafe();

      yield* TestClock.adjust("1 second");

      const { isFinal, reason } = yield* Fiber.join(sending);

      assert.isUndefined(early);

      assert.isFalse(isFinal);

      assert.include(reason, "25 seconds");
    }).pipe(Effect.provide(WithoutAlarm))
  );
});
