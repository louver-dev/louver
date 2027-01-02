import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import { eq } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";

import { AuthTables } from "#auth/auth-tables.ts";
import { savedAccess } from "#test/setup/endings.ts";
import { Owner, invite } from "#test/setup/installation.ts";
import { Services } from "#test/setup/user/connected-user.ts";
import { WatchedTurns } from "#test/setup/watched-turns.ts";

const badRequest = HttpStatus.fromLiteral("BadRequest");
const ok = HttpStatus.fromLiteral("Ok");

const Watched = Services.pipe(Layer.provideMerge(WatchedTurns.layer));

onSqlite(Watched, (it) => {
  it.effect(
    "other people can save while the first password from a link waits for its turn",
    () =>
      Effect.gen(function* () {
        const queue = yield* WatchedTurns;
        const { createLink, user: owner } = yield* Owner;
        const { link, setPassword } = yield* invite();

        yield* queue.forgetSteps;

        const gate = yield* queue.hold;
        const waiting = yield* Effect.forkChild(setPassword(link));

        yield* queue.nextStep;

        yield* createLink(owner.id);

        yield* Deferred.succeed(gate, undefined);

        const status = yield* Fiber.join(waiting);

        assert.strictEqual(status, ok);
      })
  );
});

onSqlite(Watched, (it) => {
  it.effect("a link that expires during the wait saves nothing", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const queue = yield* WatchedTurns;
      const { link, setPassword, user } = yield* invite();

      yield* queue.forgetSteps;

      const gate = yield* queue.hold;
      const waiting = yield* Effect.forkChild(setPassword(link));

      yield* queue.nextStep;

      yield* db
        .update(verifications)
        .set({ expiresAt: DateTime.toDate(DateTime.makeUnsafe(0)) })
        .where(eq(verifications.value, user.id));

      const before = yield* savedAccess;

      yield* Deferred.succeed(gate, undefined);

      const status = yield* Fiber.join(waiting);
      const after = yield* savedAccess;

      assert.strictEqual(status, badRequest);

      assert.deepStrictEqual(after, before);
    })
  );
});
