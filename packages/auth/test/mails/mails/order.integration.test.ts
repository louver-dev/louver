import { expect } from "@effect/vitest";
import { MailFailed } from "@louver/mail/mail-failed";
import { Secrets } from "@louver/server/secrets";
import { onSqlite } from "@louver/server/test-databases";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { MailServer } from "#test/setup/mails/mail-server.ts";
import { recordMails } from "#test/setup/mails/record-mails.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

const Services = PasswordLinks.layer.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      AuthTables.layer,
      InstallationWithOwner,
      MailServer.layer,
      Secrets.layer
    )
  )
);

const refused = new MailFailed({ isFinal: true, reason: "No mailbox." });
const busy = new MailFailed({ isFinal: false, reason: "Busy." });

const followsTheModel = (
  trace: Effect.Success<typeof recordMails>["trace"],
  requireActions: readonly string[]
) =>
  Effect.promise(() =>
    expect(trace).toConformTo("spec/mails.spock", {
      maxStutters: 0,
      model: "in_turn",
      requireActions: [
        "answer",
        "clean_up",
        "invite",
        "pass_time",
        ...requireActions,
      ],
      requireFields: [
        "alarm",
        "next_clean_up",
        "now",
        "running",
        "sending",
        "stages",
      ],
    })
  );

onSqlite(Services, (it) => {
  it.effect("an invitation while Louver sends goes out at once", () =>
    Effect.gen(function* () {
      const louver = yield* recordMails;

      yield* Effect.flatMap(louver.invite("ada"), Fiber.join);

      const first = yield* louver.wake;

      yield* louver.take("ada", 1);

      yield* louver.slowDown;

      yield* louver.answer("ada", first, busy);

      const invited = yield* louver.invite("bob");

      yield* louver.release;

      yield* louver.finish(first, invited);

      const second = yield* louver.wake;

      yield* louver.take("bob", 1);

      yield* louver.answer("bob", second);

      yield* louver.finish(second);

      yield* louver.passTime;

      const third = yield* louver.wake;

      yield* louver.take("ada", 4);

      yield* louver.answer("ada", third, refused);

      yield* louver.finish(third);

      yield* louver.passTime;

      yield* louver.restart("corrected");

      const fourth = yield* louver.wake;

      yield* louver.take("ada", 1);

      yield* louver.answer("ada", fourth);

      yield* louver.finish(fourth);

      yield* followsTheModel(louver.trace, ["start", "stop"]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a refused mail stops no other, and waits for other settings", () =>
    Effect.gen(function* () {
      const louver = yield* recordMails;

      yield* Effect.flatMap(louver.invite("ada"), Fiber.join);

      yield* Effect.flatMap(louver.invite("bob"), Fiber.join);

      const first = yield* louver.wake;

      yield* louver.take("ada", 1);

      yield* louver.answer("ada", first, refused);

      yield* louver.take("bob", 1);

      yield* louver.answer("bob", first, busy);

      yield* louver.finish(first);

      yield* louver.restart("wrong");

      yield* louver.passTime;

      const second = yield* louver.wake;

      yield* louver.take("bob", 4);

      yield* louver.answer("bob", second);

      yield* louver.finish(second);

      yield* louver.revoke("ada");

      yield* followsTheModel(louver.trace, ["revoke", "start", "stop"]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a mail outlives a stop, and a revoked link ends it", () =>
    Effect.gen(function* () {
      const louver = yield* recordMails;

      yield* Effect.flatMap(louver.invite("ada"), Fiber.join);

      yield* Effect.flatMap(louver.invite("bob"), Fiber.join);

      yield* louver.wake;

      yield* louver.take("ada", 1);

      yield* louver.restart("wrong");

      const second = yield* louver.wake;

      yield* louver.take("bob", 1);

      yield* louver.answer("bob", second, busy);

      yield* louver.finish(second);

      yield* louver.restart("corrected");

      const third = yield* louver.wake;

      yield* louver.take("ada", 1);

      yield* louver.revoke("ada");

      yield* louver.answer("ada", third, busy);

      yield* louver.take("bob", 1);

      yield* louver.answer("bob", third);

      yield* louver.finish(third);

      yield* louver.passTime;

      yield* followsTheModel(louver.trace, ["revoke", "start", "stop"]);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
