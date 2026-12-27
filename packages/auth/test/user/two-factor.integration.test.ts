import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { AuthTables } from "../../src/auth-tables.ts";
import { authorize } from "../setup/assistant.ts";
import { startAuthenticator } from "../setup/authenticator.ts";
import { Services } from "../setup/connected-user.ts";
import { Owner, join, openBrowser, password } from "../setup/installation.ts";
import type { Browser } from "../setup/two-factor.ts";
import {
  isSignedIn,
  joinWithAuthenticator,
  turnOn,
} from "../setup/two-factor.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const newPassword = Redacted.make("another good password");

const isAboutCodes = Schema.is(
  Schema.Struct({
    _tag: Schema.Literals(["user.backupCodesRenewed", "user.twoFactorSet"]),
    enabled: Schema.optionalKey(Schema.Boolean),
    userId: Schema.String,
  })
);

const trustBrowser = Effect.fnUntraced(function* (
  browser: Browser,
  email: string,
  code: string
) {
  yield* browser.signIn(email);

  yield* browser.post("/two-factor/verify-totp", { code, trustDevice: true });

  yield* browser.post("/sign-out", {});
});

onEachDatabase(Services, (it) => {
  it.effect("the password alone does not sign in any more", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const laptop = yield* openBrowser();

      yield* laptop.signIn(user.email);

      const withPassword = yield* isSignedIn(laptop);

      const wrong = yield* laptop.post("/two-factor/verify-totp", {
        code: "no code",
      });

      const withWrongCode = yield* isSignedIn(laptop);

      const right = yield* laptop.post("/two-factor/verify-totp", {
        code: yield* authenticator.code,
      });

      assert.deepStrictEqual(
        [withPassword, wrong, withWrongCode, right],
        [false, unauthorized, false, ok]
      );

      assert.deepStrictEqual(yield* laptop.rpc("users.current", undefined), {
        ...user,
        twoFactorEnabled: true,
      });
    })
  );

  it.effect("a code without the password is worth nothing", () =>
    Effect.gen(function* () {
      const { authenticator } = yield* joinWithAuthenticator;
      const { post } = yield* openBrowser();

      assert.strictEqual(
        yield* post("/two-factor/verify-totp", {
          code: yield* authenticator.code,
        }),
        unauthorized
      );
    })
  );

  it.effect("somebody who never entered the first code still gets in", () =>
    Effect.gen(function* () {
      const { client, user } = yield* join();

      yield* startAuthenticator(client, password);

      const laptop = yield* openBrowser();

      yield* laptop.signIn(user.email);

      assert.isTrue(yield* isSignedIn(laptop));
    })
  );

  it.effect("a backup code works once", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const code = authenticator.backupCode;
      const laptop = yield* openBrowser();
      const phone = yield* openBrowser();

      const useCode = (browser: Browser) =>
        Effect.andThen(
          browser.signIn(user.email),
          browser.post("/two-factor/verify-backup-code", { code })
        );

      assert.strictEqual(yield* useCode(laptop), ok);

      assert.isTrue(yield* isSignedIn(laptop));

      assert.strictEqual(yield* useCode(phone), unauthorized);
    })
  );

  it.effect("only the password turns it off", () =>
    Effect.gen(function* () {
      const { post, user } = yield* joinWithAuthenticator;
      const laptop = yield* openBrowser();

      const turnOff = (attempt: Redacted.Redacted) =>
        post("/two-factor/disable", { password: Redacted.value(attempt) });

      assert.strictEqual(yield* turnOff(newPassword), badRequest);

      assert.strictEqual(yield* turnOff(password), ok);

      yield* laptop.signIn(user.email);

      assert.isTrue(yield* isSignedIn(laptop));
    })
  );

  it.effect("an assistant gets no code before the second step", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const { client } = yield* openBrowser();
      const [, query = ""] = Str.split(yield* authorize(client), "?");

      const send = (path: string, body: Readonly<Record<string, string>>) =>
        HttpClientRequest.post(`/louver/auth${path}`).pipe(
          HttpClientRequest.bodyJsonUnsafe({ ...body, oauth_query: query }),
          client.execute,
          Effect.flatMap(({ text }) => text)
        );

      const first = yield* send("/sign-in/email", {
        email: user.email,
        password: Redacted.value(password),
      });

      const stillAsked = yield* authorize(client);

      const second = yield* send("/two-factor/verify-totp", {
        code: yield* authenticator.code,
      });

      assert.notInclude(first, "url");

      assert.match(stillAsked, /^\/sign-in\?/u);

      assert.include(second, '"url":"/consent?');
    })
  );

  it.effect("a trusted browser needs no code until something changes", () =>
    Effect.gen(function* () {
      const user = yield* joinWithAuthenticator;
      const { email } = user.user;
      const laptop = yield* openBrowser();

      yield* trustBrowser(laptop, email, yield* user.authenticator.code);

      yield* laptop.signIn(email);

      const trusted = yield* isSignedIn(laptop);

      yield* laptop.post("/sign-out", {});

      yield* user.changePassword();

      yield* laptop.signIn(email, newPassword);

      assert.deepStrictEqual(
        [trusted, yield* isSignedIn(laptop)],
        [true, false]
      );
    })
  );

  it.effect("a new authenticator app ends the trust in all browsers", () =>
    Effect.gen(function* () {
      const user = yield* joinWithAuthenticator;
      const { email } = user.user;
      const laptop = yield* openBrowser();

      yield* trustBrowser(laptop, email, yield* user.authenticator.code);

      yield* user.post("/two-factor/disable", {
        password: Redacted.value(password),
      });

      yield* turnOn(user);

      yield* laptop.signIn(email);

      assert.isFalse(yield* isSignedIn(laptop));
    })
  );

  it.effect("a code from the app starts one session", () =>
    Effect.gen(function* () {
      const { authenticator, user } = yield* joinWithAuthenticator;
      const code = yield* authenticator.code;
      const laptop = yield* openBrowser();
      const stranger = yield* openBrowser();

      const useCode = (browser: Browser) =>
        Effect.andThen(
          browser.signIn(user.email),
          browser.post("/two-factor/verify-totp", { code })
        );

      assert.deepStrictEqual(
        [yield* useCode(laptop), yield* useCode(stranger)],
        [ok, unauthorized]
      );

      assert.isFalse(yield* isSignedIn(stranger));
    })
  );
});

onEachDatabase(Services, (it) => {
  it.effect("an owner helps somebody who lost the phone", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* joinWithAuthenticator;
      const { id: userId } = user;
      const laptop = yield* openBrowser();
      const link = yield* askOwner("users.createPasswordLink", { userId });

      assert.strictEqual(
        yield* outcomeOf(rpc("users.removeTwoFactor", { userId })),
        "Forbidden"
      );

      yield* askOwner("users.removeTwoFactor", { userId });

      yield* laptop.setPassword(link, newPassword);

      yield* laptop.signIn(user.email, newPassword);

      assert.deepStrictEqual(
        yield* laptop.rpc("users.current", undefined),
        user
      );
    })
  );

  it.effect("owners need the password for their own account", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* Owner;
      const { id: userId } = user;

      assert.strictEqual(
        yield* outcomeOf(rpc("users.removeTwoFactor", { userId })),
        "Forbidden"
      );
    })
  );

  it.effect("only an owner sees who has it", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, user } = yield* joinWithAuthenticator;

      const seenWith = (ask: typeof rpc) =>
        ask("users.list", undefined).pipe(
          Effect.map(Arr.filter(({ id }) => id === user.id)),
          Effect.map(Arr.map(({ twoFactorEnabled }) => twoFactorEnabled))
        );

      assert.deepStrictEqual(yield* seenWith(askOwner), [true]);

      assert.deepStrictEqual(yield* seenWith(rpc), [undefined]);
    })
  );

  it.effect("the audit log says who turned it on and off", () =>
    Effect.gen(function* () {
      const { select, tables } = yield* Database;
      const { rpc: askOwner, user: owner } = yield* Owner;
      const user = yield* joinWithAuthenticator;
      const { id: userId } = user.user;

      yield* user.post("/two-factor/disable", {
        password: Redacted.value(password),
      });

      yield* turnOn(user);

      yield* user.post("/two-factor/generate-backup-codes", {
        password: Redacted.value(password),
      });

      yield* askOwner("users.removeTwoFactor", { userId });

      yield* askOwner("users.removeTwoFactor", { userId });

      const rows = yield* select()
        .from(tables.auditEvents)
        .orderBy(tables.auditEvents.id);

      const events = Arr.flatMap(rows, ({ actorId, event }) =>
        isAboutCodes(event) && event.userId === userId
          ? [[actorId, event.enabled ?? "new codes"]]
          : []
      );

      assert.deepStrictEqual(events, [
        [userId, true],
        [userId, false],
        [userId, true],
        [userId, "new codes"],
        [owner.id, false],
      ]);
    })
  );

  it.effect("the database keeps no readable key or backup code", () =>
    Effect.gen(function* () {
      const { select } = yield* Database;
      const { twoFactors } = yield* AuthTables;
      const { authenticator, user } = yield* joinWithAuthenticator;
      const { address, backupCode } = authenticator;

      const [stored] = yield* select()
        .from(twoFactors)
        .where(eq(twoFactors.userId, user.id));

      assert.include(address, encodeURIComponent("Louver (flags.localhost)"));

      assert.match(stored?.secret ?? "", /^[\da-f]{40,}$/u);

      assert.notInclude(stored?.backupCodes, backupCode);
    })
  );
});
