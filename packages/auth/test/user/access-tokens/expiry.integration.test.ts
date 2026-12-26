import { assert } from "@effect/vitest";
import { AccessTokens } from "@louver/auth/access-tokens";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";

import {
  Services,
  authenticateWith,
  outcomeWith,
} from "../../setup/connected-user.ts";
import { invite } from "../../setup/installation.ts";

const name = NameSchema.make("laptop");

onEachDatabase(Services, (it) => {
  it.effect("a token works until it expires, and stays in the list", () =>
    Effect.gen(function* () {
      const { create, list } = yield* AccessTokens;
      const { user } = yield* invite();
      const now = yield* DateTime.now;
      const inAnHour = now.pipe(DateTime.add({ hours: 1 }), DateTime.toDate);

      const { secret, token } = yield* create(user.id, {
        name,
        limits: noLimits,
        expiresAt: Option.some(inAnHour),
      });

      yield* TestClock.adjust("59 minutes");

      assert.deepStrictEqual(yield* authenticateWith(secret), user);

      yield* TestClock.adjust("1 minute");

      assert.strictEqual(yield* outcomeWith(secret), "Unauthorized");

      assert.deepStrictEqual(token.expiresAt, Option.some(inAnHour));

      assert.deepStrictEqual(yield* list(user.id), [token]);
    }).pipe(Effect.provide(TestClock.layer()))
  );

  it.effect("a new token must expire later than now", () =>
    Effect.gen(function* () {
      const { create, list } = yield* AccessTokens;
      const { user } = yield* invite();
      const now = yield* DateTime.nowAsDate;

      const invalid = yield* DateTime.nowAsDate;

      invalid.setTime(Number.NaN);

      const outcomes = yield* Effect.forEach(
        [now, invalid],
        (date) =>
          outcomeOf(
            create(user.id, {
              name,
              limits: noLimits,
              expiresAt: Option.some(date),
            })
          ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(outcomes, ["ExpiryInPast", "ExpiryInPast"]);

      assert.deepStrictEqual(yield* list(user.id), []);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
