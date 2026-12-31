import { assert } from "@effect/vitest";
import { MaxTokenLifetime } from "@louver/auth/max-token-lifetime";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { ExpiryTooLate } from "@louver/contracts/user/token-expiry";
import { onEachDatabase } from "@louver/server/test-databases";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";

import { AccessTokens } from "#auth/user/access-tokens.ts";
import {
  Services,
  TokenServices,
  authenticateWith,
  outcomeWith,
} from "#test/setup/connected-user.ts";
import { invite } from "#test/setup/installation.ts";

const name = NameSchema.make("laptop");

const afterDays = Effect.fnUntraced(function* (days: number) {
  const now = yield* DateTime.now;

  return now.pipe(DateTime.add({ days }), DateTime.toDate);
});

const withLimitOf = (lifetime: Duration.Input) =>
  Effect.provide(
    TokenServices.pipe(
      Layer.provide(
        Layer.succeed(MaxTokenLifetime, Duration.fromInput(lifetime))
      )
    ),
    { local: true }
  );

onEachDatabase(Services, (it) => {
  it.effect("a new token must expire within the limit", () =>
    Effect.gen(function* () {
      const { create, list } = yield* AccessTokens;
      const { user } = yield* invite();
      const latest = yield* afterDays(30);
      const later = yield* afterDays(31);

      const createWith = (expiresAt: Option.Option<Date>) =>
        create(user.id, { expiresAt, name, limits: noLimits });

      const refusalOf = (expiresAt: Option.Option<Date>) =>
        createWith(expiresAt).pipe(Effect.flip);

      const refused = yield* Effect.forEach(
        [Option.none(), Option.some(later)],
        refusalOf,
        { concurrency: 1 }
      );

      const error = new ExpiryTooLate({ latest });

      assert.deepStrictEqual(refused, [error, error]);

      const { token } = yield* createWith(Option.some(latest));
      const accepted = yield* list(user.id);

      assert.deepStrictEqual(accepted, [token]);
    }).pipe(withLimitOf("30 days"), Effect.provide(TestClock.layer()))
  );

  it.effect("the limit also stops tokens that are older than the limit", () =>
    Effect.gen(function* () {
      const { create } = yield* AccessTokens;
      const { user } = yield* invite();
      const soon = yield* afterDays(1);
      const latest = yield* afterDays(30);

      const forever = yield* create(user.id, {
        name,
        limits: noLimits,
        expiresAt: Option.none(),
      });

      const short = yield* create(user.id, {
        name,
        limits: noLimits,
        expiresAt: Option.some(soon),
      });

      yield* Effect.gen(function* () {
        const { list } = yield* AccessTokens;

        const underLimit = yield* list(user.id);

        assert.deepStrictEqual(underLimit, [
          Struct.assign(forever.token, { expiresAt: Option.some(latest) }),
          short.token,
        ]);

        yield* TestClock.adjust("29 days");

        const actorWithinLimit = yield* authenticateWith(forever.secret);

        assert.deepStrictEqual(actorWithinLimit, user);

        yield* TestClock.adjust("1 day");

        const outcomeAtLimit = yield* outcomeWith(forever.secret);

        assert.strictEqual(outcomeAtLimit, "Unauthorized");
      }).pipe(withLimitOf("30 days"));

      const actorWithoutLimit = yield* authenticateWith(forever.secret);

      assert.deepStrictEqual(actorWithoutLimit, user);
    }).pipe(Effect.provide(TestClock.layer()))
  );
});
