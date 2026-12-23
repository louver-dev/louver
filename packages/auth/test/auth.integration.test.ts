import { assert } from "@effect/vitest";
import { Auth } from "@louver/auth/auth";
import { EmailSchema } from "@louver/contracts/user";
import { Database } from "@louver/db/database";
import { onEachDatabase } from "@louver/server/test-databases";
import { isDefect, outcomeOf } from "@louver/server/test-shop";
import { eq } from "drizzle-orm";
import * as Arbitrary from "effect/Arbitrary";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Redacted from "effect/Redacted";

import { AuthTables } from "#auth/auth-tables.ts";

import {
  Owner,
  Rpcs,
  baseUrl,
  invite,
  join,
  openBrowser,
} from "./setup/installation.ts";
import { InstallationWithOwner } from "./setup/node.ts";

const ok = HttpStatus.fromLiteral("Ok");
const badRequest = HttpStatus.fromLiteral("BadRequest");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const forbidden = HttpStatus.fromLiteral("Forbidden");
const notFound = HttpStatus.fromLiteral("NotFound");
const tooLarge = HttpStatus.fromLiteral("PayloadTooLarge");
const tooManyRequests = HttpStatus.fromLiteral("TooManyRequests");

const secret = Redacted.make("x".repeat(32));
const newPassword = Redacted.make("another good password");

const handleDirectly = Effect.fnUntraced(function* (
  path: string,
  init: RequestInit = {},
  pathOfRequest = path
) {
  const { handle } = yield* Auth;

  const request = HttpServerRequest.fromWeb(
    new Request(`${baseUrl}/louver/auth${pathOfRequest}`, init)
  );

  const response = HttpServerResponse.toWeb(
    yield* handle(path).pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, request)
    )
  );

  const body: unknown = yield* Effect.promise(() => response.json());

  return { status: response.status, body };
});

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("the first owner signs in, and each call knows who it is", () =>
    Effect.gen(function* () {
      const { rpc, user } = yield* Owner;

      assert.deepStrictEqual(yield* rpc("users.current", undefined), user);
    })
  );

  it.effect("without a session, only the setup answers", () =>
    Effect.gen(function* () {
      const { rpc } = yield* openBrowser();

      const open = Array.from(Rpcs.requests.values(), ({ _tag, middlewares }) =>
        middlewares.size === 0 ? [_tag] : []
      ).flat();

      assert.deepStrictEqual(open, ["setup.isDone", "setup.run"]);
      assert.strictEqual(
        yield* outcomeOf(rpc("projects.list", undefined)),
        "Unauthorized"
      );
    })
  );

  it.effect("a new user sets a password with the link, and only once", () =>
    Effect.gen(function* () {
      const { link, rpc, setPassword, signIn, user } = yield* invite();

      assert.strictEqual(yield* signIn(user.email), unauthorized);
      assert.strictEqual(
        yield* setPassword(link, Redacted.make("too short")),
        badRequest
      );
      assert.strictEqual(yield* setPassword(link), ok);
      assert.strictEqual(yield* setPassword(link, newPassword), badRequest);
      assert.strictEqual(yield* signIn(user.email), ok);
      assert.deepStrictEqual(yield* rpc("users.current", undefined), user);
    })
  );

  it.effect("a new link replaces the old one, and ends the sessions", () =>
    Effect.gen(function* () {
      const { rpc: askOwner } = yield* Owner;
      const { rpc, setPassword, user } = yield* join();
      const { email, id: userId } = user;
      const visitor = yield* openBrowser();

      const first = yield* askOwner("users.createPasswordLink", { userId });
      const second = yield* askOwner("users.createPasswordLink", { userId });

      assert.strictEqual(yield* setPassword(first, newPassword), badRequest);
      assert.strictEqual(
        yield* outcomeOf(rpc("users.current", undefined)),
        "Success"
      );
      assert.strictEqual(yield* setPassword(second, newPassword), ok);
      assert.strictEqual(
        yield* outcomeOf(rpc("users.current", undefined)),
        "Unauthorized"
      );
      assert.strictEqual(yield* visitor.signIn(email), unauthorized);
      assert.strictEqual(yield* visitor.signIn(email, newPassword), ok);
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

        assert.strictEqual(
          yield* outcomeOf(rpc("users.current", undefined)),
          "Unauthorized"
        );
        assert.strictEqual(yield* setPassword(link), badRequest);
        assert.strictEqual(yield* signIn(user.email), unauthorized);
      })
  );

  it.effect("signs out", () =>
    Effect.gen(function* () {
      const { post, rpc } = yield* join();

      assert.strictEqual(yield* post("/sign-out", {}), ok);
      assert.strictEqual(
        yield* outcomeOf(rpc("users.current", undefined)),
        "Unauthorized"
      );
    })
  );

  it.effect("each address gets three sign-ins in ten seconds", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const guesser = yield* openBrowser();

      const statuses = yield* Effect.replicateEffect(
        guesser.signIn(user.email, newPassword),
        4
      );

      const other = yield* openBrowser();

      assert.deepStrictEqual(statuses, [
        unauthorized,
        unauthorized,
        unauthorized,
        tooManyRequests,
      ]);
      assert.strictEqual(yield* other.signIn(user.email), ok);
    })
  );

  it.effect("nobody chooses the address that counts", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const address = "2001:db8:1::1";

      const statuses = yield* Effect.forEach(
        ["2001:db8:2::1", "2001:db8:3::1", "2001:db8:4::1", "2001:db8:5::1"],
        (claimed) =>
          Effect.flatMap(
            openBrowser({
              "x-forwarded-for": claimed,
              "x-louver-client-ip": claimed,
              "x-test-ip": address,
            }),
            ({ signIn }) => signIn(user.email, newPassword)
          ),
        { concurrency: 1 }
      );

      const withoutProxy = yield* Effect.forEach(
        ["2001:db8:2::1", "2001:db8:3::1", "2001:db8:4::1", "2001:db8:5::1"],
        (claimed) =>
          handleDirectly("/sign-in/email", {
            body: `{"email":"${user.email}","password":"${Redacted.value(newPassword)}"}`,
            headers: {
              "content-type": "application/json",
              "x-louver-client-ip": claimed,
            },
            method: "POST",
          }),
        { concurrency: 1 }
      );

      assert.strictEqual(statuses.at(-1), tooManyRequests);
      assert.strictEqual(withoutProxy.at(-1)?.status, tooManyRequests);
    })
  );

  it.effect("a proxy that sends no address is worth one warning", () => {
    const lines: string[] = [];

    const Lines = Logger.layer([
      Logger.map(Logger.formatJson, (line) => {
        lines.push(line);
      }),
    ]);

    return Effect.gen(function* () {
      yield* Effect.replicateEffect(handleDirectly("/get-session"), 2);

      assert.strictEqual(lines.length, 1);
      assert.include(lines[0], "CLIENT_IP_HEADER");
    }).pipe(
      Effect.provide(Layer.merge(Lines, Auth.layer({ baseUrl, secret })))
    );
  });

  it.effect("another website cannot use the session", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const origin = "https://evil.test";
      const { rpc, signIn } = yield* openBrowser();
      yield* signIn(user.email);

      assert.strictEqual(
        yield* outcomeOf(
          rpc("users.current", undefined, { headers: { origin } })
        ),
        "Unauthorized"
      );
      const evil = yield* openBrowser({ origin });
      assert.strictEqual(yield* evil.signIn(user.email), forbidden);
    })
  );

  it.effect("every address that a user can have is one to sign in with", () =>
    Effect.gen(function* () {
      const emails = yield* Arbitrary.sampleEffect(
        Arbitrary.schema(EmailSchema),
        { count: 20 }
      );

      const statuses = yield* Effect.forEach(
        emails,
        (email) => Effect.flatMap(openBrowser(), ({ signIn }) => signIn(email)),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(
        emails.filter((_, index) => statuses[index] !== unauthorized),
        []
      );
    })
  );

  it.effect("reads no more than a sign-in can need", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const { signIn } = yield* openBrowser();
      const huge = Redacted.make("x".repeat(100_000));

      assert.strictEqual(yield* signIn(user.email, huge), tooLarge);
    })
  );

  it.effect("somebody signed in for days still sees the own sessions", () =>
    Effect.gen(function* () {
      const { update } = yield* Database;
      const { sessions } = yield* AuthTables;
      const { get, user } = yield* join();

      const weekStart = yield* Effect.map(DateTime.now, (now) =>
        DateTime.toDate(DateTime.subtract(now, { days: 6 }))
      );

      yield* update(sessions)
        .set({ createdAt: weekStart })
        .where(eq(sessions.userId, user.id));

      assert.strictEqual(yield* get("/list-sessions"), ok);
    }).pipe(Effect.provide(AuthTables.layer))
  );

  it.effect("the name changes only where it is checked", () =>
    Effect.gen(function* () {
      const { post } = yield* join();

      assert.strictEqual(yield* post("/update-user", { name: "" }), notFound);
    })
  );

  it.effect("a path cannot hide an endpoint that stays closed", () =>
    Effect.gen(function* () {
      const { body } = yield* handleDirectly("/get-session", {}, "/ok");

      assert.isNull(body);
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

      assert.isTrue(yield* isDefect(start));
    })
  );

  it.effect("nobody signs up without an invitation", () =>
    Effect.gen(function* () {
      const { post } = yield* openBrowser();

      const status = yield* post("/sign-up/email", {
        email: "eve@example.com",
        name: "Eve",
        password: Redacted.value(newPassword),
      });

      assert.strictEqual(status, notFound);
    })
  );
});
