import { assert } from "@effect/vitest";
import { Mails } from "@louver/auth/mails";
import { Database } from "@louver/db/database";
import type { MailFailed } from "@louver/mail/mail-failed";
import { eq } from "drizzle-orm";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Scope from "effect/Scope";
import * as TestClock from "effect/testing/TestClock";
import { createTrace } from "vitest-spock";

import { AuthTables } from "#auth/auth-tables.ts";
import { PasswordLinks } from "#auth/password-links.ts";
import { invite } from "#test/setup/installation.ts";
import { baseUrl } from "#test/setup/services.ts";

import { MailServer } from "./mail-server.ts";

/** Who gets a mail in the model. */
export type Person = "ada" | "bob";

const minute = 60_000;
const minutesOf = (time: Date) => time.getTime() / minute;

const answerIn = (failure: MailFailed | "Taken") => {
  if (failure === "Taken") {
    return failure;
  }

  return failure.isFinal ? "RefusedForGood" : "TryLater";
};

/**
 * Runs `Mails` with a clock, an alarm and a mail server that the test controls, and records each step for
 * `spec/mails.spock`.
 *
 * `wake` is the alarm, and `take` expects a mail at the server, and how many minutes later Louver would try again. After `slowDown`, the next plan
 * waits for `release` before it sets the alarm. `restart` stops Louver in the middle of its work.
 */
export const recordMails = Effect.gen(function* () {
  const db = yield* Database;
  const { mails: rows } = yield* AuthTables;
  const links = yield* PasswordLinks;
  const { answer, received } = yield* MailServer;
  const { user: ada } = yield* invite();
  const { user: bob } = yield* invite();
  const people = { ada, bob };

  const alarm = yield* Ref.make<number | null>(null);
  const isSlow = yield* Ref.make(false);
  const linkIds = yield* Ref.make(new Map<Person, string>());
  const planned = yield* Queue.unbounded<true>();
  const released = yield* Queue.unbounded<true>();

  const start = Effect.fnUntraced(function* (settings: string) {
    const scope = yield* Scope.make();

    const context = yield* Mails.layer({
      baseUrl,
      wakeAt: Effect.fnUntraced(function* (time) {
        if (yield* Ref.getAndSet(isSlow, false)) {
          yield* Queue.offer(planned, true);

          yield* Queue.take(released);
        }

        yield* Ref.set(alarm, minutesOf(time));
      }),
    }).pipe(
      Layer.provide(MailServer.mailer(settings)),
      Layer.fresh,
      Layer.buildWithScope(scope)
    );

    return { scope, ...Context.get(context, Mails) };
  });

  const louver = yield* Effect.flatMap(start("wrong"), Ref.make);

  const rowOf = Effect.fnUntraced(function* (person: Person) {
    const linkId = (yield* Ref.get(linkIds)).get(person) ?? "";

    const [row] = yield* db.select().from(rows).where(eq(rows.linkId, linkId));

    return row;
  });

  const stageOf = Effect.fnUntraced(function* (person: Person) {
    const all = yield* Ref.get(linkIds);
    const row = yield* rowOf(person);

    if (row === undefined) {
      return all.has(person) ? "Over" : "New";
    }

    return row.dueAt === null ? "Refused" : "Waiting";
  });

  const stages = Effect.all(
    { ada: stageOf("ada"), bob: stageOf("bob") },
    { concurrency: 1 }
  );

  const trace = createTrace({
    alarm: null,
    now: 0,
    running: true,
    sending: null,
    stages: yield* stages,
  });

  const record = Effect.fnUntraced(function* (
    action: string,
    args: readonly (boolean | number | string)[],
    changes: Readonly<Record<string, boolean | number | string | null>> = {}
  ) {
    trace.step(action, args, { ...changes, stages: yield* stages });
  });

  const now = Effect.map(DateTime.nowAsDate, minutesOf);

  return {
    trace,
    answer: Effect.fnUntraced(function* (
      person: Person,
      sending: Fiber.Fiber<void>,
      failure: MailFailed | "Taken" = "Taken"
    ) {
      yield* answer(failure === "Taken" ? Effect.void : failure);

      yield* Effect.raceAll([
        Queue.peek(received),
        Queue.peek(planned),
        Fiber.await(sending),
      ]);

      yield* record("answer", [person, answerIn(failure)], {
        sending: null,
      });
    }),

    invite: Effect.fnUntraced(function* (person: Person) {
      const mails = yield* Ref.get(louver);
      const { id: linkId } = yield* links.replace(people[person].id);

      yield* Ref.update(linkIds, (all) => new Map([...all, [person, linkId]]));

      const inviting = yield* Effect.forkChild(
        mails.add({ linkId, language: "en", userId: people[person].id }),
        { startImmediately: true }
      );

      yield* record("invite", [person, "people"]);

      return inviting;
    }),

    passTime: Effect.gen(function* () {
      yield* TestClock.adjust("1 minute");

      yield* record("pass_time", [], {
        alarm: yield* Ref.get(alarm),
        now: yield* now,
      });
    }),

    release: Queue.take(planned).pipe(
      Effect.andThen(Queue.offer(released, true))
    ),

    restart: Effect.fnUntraced(function* (settings: string) {
      const { scope } = yield* Ref.get(louver);

      yield* Scope.close(scope, Exit.void);

      yield* record("stop", [], { running: false, sending: null });

      yield* Effect.flatMap(start(settings), (next) => Ref.set(louver, next));

      yield* record("start", ["louver", settings !== "wrong"], {
        running: true,
      });
    }),

    revoke: Effect.fnUntraced(function* (person: Person) {
      yield* links.revoke(people[person].id);

      yield* record("revoke", [person]);
    }),

    slowDown: Ref.set(isSlow, true),

    take: Effect.fnUntraced(function* (person: Person, pause: number) {
      const { to } = yield* Queue.take(received);
      const { dueAt = null } = (yield* rowOf(person)) ?? {};
      const time = yield* now;

      assert.strictEqual(to, people[person].email);

      assert.strictEqual(dueAt && minutesOf(dueAt) - time, pause);

      yield* record("take", [person, pause], { sending: person });
    }),

    wake: Effect.gen(function* () {
      const { scope, sendDue } = yield* Ref.get(louver);
      const time = yield* Ref.getAndSet(alarm, null);

      const current = yield* now;

      assert.isAtMost(time ?? Number.POSITIVE_INFINITY, current);

      return yield* Effect.forkIn(sendDue, scope);
    }),
  };
});
