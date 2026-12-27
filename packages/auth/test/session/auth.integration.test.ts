import { assert } from "@effect/vitest";
import { Auth } from "@louver/auth/auth";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "../../src/auth-tables.ts";
import {
  Owner,
  Rpcs,
  baseUrl,
  invite,
  join,
  openBrowser,
  password,
} from "../setup/installation.ts";
import { InstallationWithOwner } from "../setup/node.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const forbidden = HttpStatus.fromLiteral("Forbidden");
const notFound = HttpStatus.fromLiteral("NotFound");

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("without a session, only the setup answers", () =>
    Effect.gen(function* () {
      const { rpc } = yield* openBrowser();

      const open = Array.from(Rpcs.requests.values(), ({ _tag, middlewares }) =>
        middlewares.size === 0 ? [_tag] : []
      ).flat();

      const outcomeForVisitor = yield* outcomeOf(
        rpc("projects.list", undefined)
      );

      assert.deepStrictEqual(open, ["setup.isDone", "setup.run"]);

      assert.strictEqual(outcomeForVisitor, "Unauthorized");
    })
  );

  it.effect("a password that is too short does not use up the link", () =>
    Effect.gen(function* () {
      const { link, setPassword } = yield* invite();
      const tooShort = Redacted.make("too short");

      const statusOfShort = yield* setPassword(link, tooShort);
      const statusOfLong = yield* setPassword(link);

      assert.strictEqual(statusOfShort, badRequest);

      assert.strictEqual(statusOfLong, ok);
    })
  );

  it.effect(
    "a removed user is signed out at once, and links stop working",
    () =>
      Effect.gen(function* () {
        const { rpc: askOwner } = yield* Owner;
        const { rpc, setPassword, signIn, user } = yield* join();
        const { id: userId } = user;
        const link = yield* askOwner("users.createPasswordLink", { userId });

        yield* askOwner("users.remove", { userId });

        const outcomeInSession = yield* outcomeOf(
          rpc("users.current", undefined)
        );

        const linkStatus = yield* setPassword(link);
        const signInStatus = yield* signIn(user.email);

        assert.strictEqual(outcomeInSession, "Unauthorized");

        assert.strictEqual(linkStatus, badRequest);

        assert.strictEqual(signInStatus, unauthorized);
      })
  );

  it.effect("signs out", () =>
    Effect.gen(function* () {
      const { post, rpc } = yield* join();

      const signOutStatus = yield* post("/sign-out", {});

      const outcomeAfterwards = yield* outcomeOf(
        rpc("users.current", undefined)
      );

      assert.strictEqual(signOutStatus, ok);

      assert.strictEqual(outcomeAfterwards, "Unauthorized");
    })
  );

  it.effect("another website cannot use the session", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const origin = "https://evil.test";
      const { rpc, signIn } = yield* openBrowser();

      yield* signIn(user.email);

      const outcomeInSession = yield* outcomeOf(
        rpc("users.current", undefined, { headers: { origin } })
      );

      const evil = yield* openBrowser({ origin });
      const evilSignIn = yield* evil.signIn(user.email);

      assert.strictEqual(outcomeInSession, "Unauthorized");

      assert.strictEqual(evilSignIn, forbidden);
    })
  );

  it.effect("somebody signed in for days still sees the own sessions", () =>
    Effect.gen(function* () {
      const { update } = yield* Database;
      const { sessions } = yield* AuthTables;
      const { get, user } = yield* join();

      const weekStart = yield* Effect.map(DateTime.now, (now) =>
        now.pipe(DateTime.subtract({ days: 6 }), DateTime.toDate)
      );

      yield* update(sessions)
        .set({ createdAt: weekStart })
        .where(eq(sessions.userId, user.id));

      const listStatus = yield* get("/list-sessions");

      assert.strictEqual(listStatus, ok);
    }).pipe(Effect.provide(AuthTables.layer))
  );

  it.effect("nobody signs up, or changes a name that nobody checks", () =>
    Effect.gen(function* () {
      const { post } = yield* join();

      const signUpStatus = yield* post("/sign-up/email", {
        email: "eve@example.com",
        name: "Eve",
        password: Redacted.value(password),
      });

      const renameStatus = yield* post("/update-user", { name: "" });

      assert.strictEqual(signUpStatus, notFound);

      assert.strictEqual(renameStatus, notFound);
    })
  );

  it.effect("a link with characters that no database keeps is a bad one", () =>
    Effect.gen(function* () {
      const { setPassword } = yield* openBrowser();

      const status = yield* setPassword({
        expiresAt: DateTime.toDate(DateTime.makeUnsafe(0)),
        token: Redacted.make("a\u0000b"),
      });

      assert.strictEqual(status, badRequest);
    })
  );

  it.effect("a short secret stops the start", () =>
    Effect.gen(function* () {
      const start = Layer.build(
        Auth.layer({ baseUrl, secret: Redacted.make("short") })
      );

      const isStopped = yield* isDefect(start);

      assert.isTrue(isStopped);
    })
  );
});
