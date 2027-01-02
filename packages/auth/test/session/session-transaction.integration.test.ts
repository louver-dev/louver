import { assert } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Overtaking, overtake } from "@louver/db/test-overtake";
import { onSqlite } from "@louver/server/test-databases";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { authorize, authorizeParameters } from "#test/setup/assistant.ts";
import { startAuthenticator } from "#test/setup/authenticator.ts";
import { Services, connectUser } from "#test/setup/connected-user.ts";
import {
  endingsOf,
  savedAccess,
  withoutDeletesIn,
  withoutTable,
} from "#test/setup/endings.ts";
import {
  Owner,
  join,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import type { Browser } from "#test/setup/two-factor.ts";
import {
  isSignedIn,
  joinWithAuthenticator,
  turnOff,
} from "#test/setup/two-factor.ts";

const ok = HttpStatus.fromLiteral("Ok");
const tooManyRequests = HttpStatus.fromLiteral("TooManyRequests");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const internalServerError = HttpStatus.fromLiteral("InternalServerError");

const latest = Redacted.make("another good password");

const ownPassword = Redacted.value(password);

const newCodes = ({ post }: Browser) =>
  post("/two-factor/generate-backup-codes", { password: ownPassword });

const newPassword = (revokeOtherSessions: boolean) => (browser: Browser) =>
  browser.post("/change-password", {
    currentPassword: ownPassword,
    newPassword: Redacted.value(latest),
    revokeOtherSessions,
  });

const entriesOfAccess = ({ auditEvents }: Effect.Success<typeof savedAccess>) =>
  Arr.filter(auditEvents, ({ subject }) => subject !== "user");

const createToken = ({ rpc }: Effect.Success<ReturnType<typeof join>>) =>
  rpc("accessTokens.create", {
    expiresAt: Option.none(),
    limits: noLimits,
    name: NameSchema.make("Script"),
  });

const confirmCode = Effect.fnUntraced(function* ({ client, post }: Browser) {
  const { code } = yield* startAuthenticator(client, password);

  return {
    send: Effect.flatMap(code, (now) =>
      post("/two-factor/verify-totp", { code: now })
    ),
  };
});

onSqlite(Services.pipe(Layer.provideMerge(Overtaking)), (it) => {
  const savesOnlyWithSession = Effect.fnUntraced(function* <E, R>(
    browser: Browser,
    request: Effect.Effect<number, E, R>,
    ending = Effect.asVoid(browser.post("/sign-out", {})).pipe(Effect.orDie)
  ) {
    const [status, saved] = yield* overtake({
      before: "transaction",
      first: request,
      second: ending.pipe(Effect.andThen(savedAccess)),
    });

    const after = yield* savedAccess;
    const isIn = yield* isSignedIn(browser);

    assert.strictEqual(status, unauthorized);

    assert.deepStrictEqual(after, saved);

    assert.isFalse(isIn);
  });

  it.effect.each([
    ["turns off two-factor authentication", turnOff],
    ["makes new backup codes", newCodes],
    ["changes the password", newPassword(true)],
    ["changes the password and keeps other sessions", newPassword(false)],
  ] as const)("a session that ended never %s", ([, request]) =>
    Effect.gen(function* () {
      const user = yield* joinWithAuthenticator;

      yield* savesOnlyWithSession(user, request(user));
    })
  );

  it.effect("a session that expired never changes the password", () =>
    Effect.gen(function* () {
      const user = yield* join();
      const { expiry } = yield* endingsOf(user);

      yield* savesOnlyWithSession(user, newPassword(true)(user), expiry);
    })
  );

  it.effect(
    "a session that ended never turns on two-factor authentication",
    () =>
      Effect.gen(function* () {
        const user = yield* join();
        const { send } = yield* confirmCode(user);

        yield* savesOnlyWithSession(user, send);
      })
  );

  it.effect("a session that ended connects no assistant", () =>
    Effect.gen(function* () {
      const user = yield* join();
      const page = yield* authorize(user.client);
      const [, query = ""] = Str.split(page, "?");

      const [status, saved] = yield* overtake({
        before: "transaction",
        first: user.post("/oauth2/consent", {
          accept: true,
          limits: noLimits,
          oauth_query: query,
          scope: authorizeParameters.scope,
        }),
        second: user.post("/sign-out", {}).pipe(Effect.andThen(savedAccess)),
      });

      const after = yield* savedAccess;

      assert.strictEqual(status, unauthorized);

      assert.deepStrictEqual(after, saved);
    })
  );

  it.effect("a request whose entry in the log is not saved saves nothing", () =>
    Effect.gen(function* () {
      const user = yield* joinWithAuthenticator;
      const before = yield* savedAccess;

      const status = yield* turnOff(user).pipe(
        withoutTable("louver_audit_log")
      );

      const after = yield* savedAccess;

      assert.strictEqual(status, internalServerError);

      assert.deepStrictEqual(after, before);
    })
  );

  it.effect(
    "an error between two writes saves nothing and lets in the next request",
    () =>
      Effect.gen(function* () {
        const user = yield* joinWithAuthenticator;
        const before = yield* savedAccess;

        const failed = yield* turnOff(user).pipe(
          withoutTable("louver_two_factors")
        );

        const after = yield* savedAccess;
        const next = yield* turnOff(user);

        assert.deepStrictEqual([failed, next], [internalServerError, ok]);

        assert.deepStrictEqual(after, before);
      })
  );

  it.effect(
    "a new password that cannot end the other sessions saves nothing",
    () =>
      Effect.gen(function* () {
        const user = yield* connectUser();
        const elsewhere = yield* openBrowser();

        yield* createToken(user);

        yield* elsewhere.signIn(user.user.email);

        const before = yield* savedAccess;

        const status = yield* newPassword(false)(user).pipe(
          withoutDeletesIn("louver_sessions")
        );

        const after = yield* savedAccess;

        assert.strictEqual(status, internalServerError);

        assert.deepStrictEqual(after, before);
      })
  );

  it.effect(
    "tokens and assistants end together after a new password from a link",
    () =>
      Effect.gen(function* () {
        const user = yield* connectUser();
        const { createLink } = yield* Owner;

        yield* createToken(user);

        const link = yield* createLink(user.user.id);
        const before = yield* savedAccess;

        const status = yield* user
          .setPassword(link, latest)
          .pipe(withoutDeletesIn("louver_access_tokens"));

        const after = yield* savedAccess;

        assert.strictEqual(status, internalServerError);

        assert.deepStrictEqual(
          [after.accessTokens, after.assistants, entriesOfAccess(after)],
          [before.accessTokens, before.assistants, entriesOfAccess(before)]
        );
      })
  );

  it.effect("a refused request does not hold up the next one of the user", () =>
    Effect.gen(function* () {
      const user = yield* joinWithAuthenticator;
      const { backupCode: code } = user.authenticator;

      yield* overtake({
        before: "transaction",
        first: turnOff(user),
        second: user.post("/sign-out", {}),
      });

      yield* user.signIn(user.user.email);

      const status = yield* user.post("/two-factor/verify-backup-code", {
        code,
      });

      assert.strictEqual(status, ok);
    })
  );

  it.effect(
    "a request whose client left lets in the next one of the user",
    () =>
      Effect.gen(function* () {
        const user = yield* joinWithAuthenticator;
        const request = yield* Deferred.make<Fiber.Fiber<number, unknown>>();

        yield* overtake({
          before: "transaction",
          first: newCodes(user).pipe(
            Effect.forkChild,
            Effect.tap((running) => Deferred.succeed(request, running)),
            Effect.flatMap(Fiber.await)
          ),
          second: Deferred.await(request).pipe(
            Effect.flatMap(Fiber.interrupt),
            Effect.andThen(Effect.sleep("200 millis"))
          ),
        });

        const status = yield* newCodes(user).pipe(
          Effect.repeat({ until: (now) => now !== tooManyRequests })
        );

        assert.strictEqual(status, ok);
      })
  );
});
