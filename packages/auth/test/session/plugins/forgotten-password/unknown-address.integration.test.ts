import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as Tracer from "effect/Tracer";

import {
  Owner,
  invite,
  newUser,
  openBrowser,
} from "#test/setup/installation.ts";
import { Inbox } from "#test/setup/mails/inbox.ts";

const spans: Tracer.NativeSpan[] = [];

const Recorder = Layer.succeed(
  Tracer.Tracer,
  Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);

      spans.push(span);

      return span;
    },
  })
);

const countLookUps = () =>
  Arr.countBy(spans, ({ attributes }) =>
    Str.includes("louver_users")(String(attributes.get("db.query.text")))
  );

const Services = Inbox.layer.pipe(
  Layer.provideMerge(Layer.mergeAll(TestClock.layer(), Recorder))
);

onSqlite(Services, (it) => {
  it.effect(
    "Louver looks for the user a second after the answer, and only a user gets a mail",
    () =>
      Effect.gen(function* () {
        const { nextMail, received } = yield* Inbox;
        const { rpc } = yield* Owner;
        const { user } = yield* invite();
        const { email: unknown } = yield* newUser;
        const late = yield* newUser;

        yield* nextMail("Your invitation to Louver");

        const { askForLink } = yield* openBrowser();
        const before = countLookUps();

        yield* askForLink(unknown);

        yield* askForLink(user.email);

        yield* askForLink(late.email);

        const after = countLookUps();

        yield* TestClock.adjust("999 millis");

        yield* rpc("users.create", { ...late, language: "en", owner: false });

        const invitation = yield* Queue.take(received);

        yield* TestClock.adjust("1 millis");

        const links = yield* Queue.takeN(received, 2);
        const others = yield* Queue.clear(received);

        assert.isAbove(before, 0);

        assert.strictEqual(after, before);

        assert.strictEqual(invitation.to, late.email);

        assert.sameMembers(
          Arr.map([...links, ...others], ({ to }) => to),
          [user.email, late.email]
        );
      })
  );
});
