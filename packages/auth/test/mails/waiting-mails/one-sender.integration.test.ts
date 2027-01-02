import { assert } from "@effect/vitest";
import { Mails } from "@louver/auth/mails";
import { onSqlite } from "@louver/server/test-databases";
import { shortTurns } from "@louver/server/test-trace";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";

import { invite } from "#test/setup/installation.ts";
import { InstallationWithMails } from "#test/setup/mails/installation-with-mails.ts";
import { MailServer } from "#test/setup/mails/mail-server.ts";

onSqlite(InstallationWithMails.pipe(Layer.provideMerge(shortTurns)), (it) => {
  it.effect("two senders at the same time send each mail once", () =>
    Effect.gen(function* () {
      const { sendDue } = yield* Mails;
      const { answer, received } = yield* MailServer;
      const { user: ada } = yield* invite();
      const { user: bob } = yield* invite();

      yield* Effect.replicateEffect(answer(Effect.void), 4);

      yield* Effect.all([sendDue, sendDue], { concurrency: 2 });

      const sent = yield* Queue.clear(received);

      assert.sameMembers(
        Arr.map(sent, ({ to }) => to),
        [ada.email, bob.email]
      );
    })
  );
});
