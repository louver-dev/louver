import { assert } from "@effect/vitest";
import { onEachDatabase } from "@louver/server/test-databases";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";

import { Services } from "#test/setup/connected-user.ts";
import { join, openBrowser, password } from "#test/setup/installation.ts";
import { isSignedIn, joinWithAuthenticator } from "#test/setup/two-factor.ts";

const ok = HttpStatus.fromLiteral("Ok");
const tooMany = HttpStatus.fromLiteral("TooManyRequests");

onEachDatabase(Services, (it) => {
  it.effect("many codes at the same time do not get past the limit", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const browsers = yield* Effect.replicateEffect(openBrowser(), 12);

      yield* Effect.forEach(browsers, ({ signIn }) => signIn(user.email), {
        concurrency: "unbounded",
      });

      const answers = yield* Effect.forEach(
        browsers,
        ({ post }) => post("/two-factor/verify-totp", { code: "000000" }),
        { concurrency: "unbounded" }
      );

      const compared = Arr.filter(answers, (status) => status !== tooMany);

      assert.isAtMost(compared.length, 10);

      const laptop = yield* openBrowser();

      yield* laptop.signIn(user.email);

      yield* laptop.post("/two-factor/verify-totp", {
        code: yield* authenticator.code,
      });

      const withRightCode = yield* isSignedIn(laptop);

      assert.strictEqual(withRightCode, compared.length < 10);
    })
  );

  it.effect("two keys at the same time do not replace each other", () =>
    Effect.gen(function* () {
      const { post } = yield* join();

      const start = post("/two-factor/enable", {
        password: Redacted.value(password),
      });

      const answers = yield* Effect.all([start, start], {
        concurrency: "unbounded",
      });

      const afterwards = yield* start;

      assert.sameMembers(answers, [ok, tooMany]);

      assert.strictEqual(afterwards, ok);
    })
  );
});
