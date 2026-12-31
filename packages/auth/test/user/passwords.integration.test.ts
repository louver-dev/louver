import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";
import { passwords } from "#auth/user/passwords.ts";
import { Services } from "#test/setup/connected-user.ts";
import {
  Owner,
  join,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { joinWithAuthenticator } from "#test/setup/two-factor.ts";
import { WatchedTurns } from "#test/setup/watched-turns.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const wrong = Redacted.make("another good password");

const stored =
  "bd2c3fec3be8242126f008ae919c1489:85323a33ce05bfc548a1d4564bfac13965704f8483ebb283f9f529958534519e6812897778f7f7bf25c80f5d01bf55a26e36501d0f3e2bdbaff39f34311f1ea2";

onSqlite(Services.pipe(Layer.provideMerge(WatchedTurns.layer)), (it) => {
  it.effect("a password from an older version still works", () =>
    Effect.gen(function* () {
      const { verify } = yield* passwords;

      const right = yield* verify(password, stored);
      const other = yield* verify(wrong, stored);

      assert.deepStrictEqual([right, other], [true, false]);
    })
  );

  it.effect("a request that nobody waits for leaves the queue", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { verifications } = yield* AuthTables;
      const queue = yield* WatchedTurns;
      const { post, rpc } = yield* joinWithAuthenticator;
      const claims = yield* db.$count(verifications);

      const turnOff = post("/two-factor/disable", {
        password: Redacted.value(password),
      });

      yield* queue.forgetSteps;

      const gate = yield* queue.hold;
      const abandoned = yield* Effect.forkChild(turnOff);
      const came = yield* queue.nextStep;

      yield* Fiber.interrupt(abandoned);

      const left = yield* queue.nextStep;

      yield* db
        .$count(verifications)
        .pipe(Effect.repeat({ until: (count) => count === claims }));

      const again = yield* Effect.forkChild(turnOff);
      const cameAgain = yield* queue.nextStep;
      const { twoFactorEnabled } = yield* rpc("users.current", undefined);

      yield* Deferred.succeed(gate, undefined);

      const status = yield* Fiber.join(again);

      assert.deepStrictEqual([came, left, cameAgain], ["came", "left", "came"]);

      assert.isTrue(twoFactorEnabled);

      assert.strictEqual(status, ok);
    })
  );

  it.effect("a password that changes meanwhile signs nobody in", () =>
    Effect.gen(function* () {
      const queue = yield* WatchedTurns;
      const { rpc: askOwner } = yield* Owner;
      const { setPassword, user } = yield* join();
      const stranger = yield* openBrowser();

      const link = yield* askOwner("users.createPasswordLink", {
        userId: user.id,
      });

      yield* queue.forgetSteps;

      const beforeReset = yield* queue.hold;
      const reset = yield* Effect.forkChild(setPassword(link, wrong));

      yield* queue.nextStep;

      const beforeSignIn = yield* queue.hold;
      const signIn = yield* Effect.forkChild(stranger.signIn(user.email));

      yield* queue.nextStep;

      yield* Deferred.succeed(beforeReset, undefined);

      const statusOfReset = yield* Fiber.join(reset);

      yield* Deferred.succeed(beforeSignIn, undefined);

      const statusOfSignIn = yield* Fiber.join(signIn);

      assert.strictEqual(statusOfReset, ok);

      assert.strictEqual(statusOfSignIn, unauthorized);
    })
  );
});
