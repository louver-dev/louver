import { assert } from "@effect/vitest";
import { Auth } from "@louver/auth/auth";
import { EmailSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { onSqlite } from "@louver/server/test-databases";
import { statementsOf } from "@louver/server/test-trace";
import { eq } from "drizzle-orm";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { AuthTables } from "#auth/auth-tables.ts";
import { Owner, join, openBrowser } from "#test/setup/installation.ts";
import { Log } from "#test/setup/log.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";
import { baseUrl } from "#test/setup/services.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
const tooLarge = HttpStatus.fromLiteral("PayloadTooLarge");
const tooManyRequests = HttpStatus.fromLiteral("TooManyRequests");

const newPassword = Redacted.make("another good password");

const handleDirectly = Effect.fnUntraced(function* (
  path: `/${string}`,
  init: RequestInit = {},
  pathOfRequest = path
) {
  const { handle } = yield* Auth;

  const request = HttpServerRequest.fromWeb(
    new Request(`${baseUrl}/louver/auth${pathOfRequest}`, init)
  );

  const answer = yield* handle(path).pipe(
    Effect.provideService(HttpServerRequest.HttpServerRequest, request)
  );

  const response = HttpServerResponse.toWeb(answer);
  const body: unknown = yield* Effect.promise(() => response.json());

  return { status: response.status, body };
});

const wrongSignIn = (email: string, headers = {}) =>
  handleDirectly("/sign-in/email", {
    body: `{"email":"${email}","password":"${Redacted.value(newPassword)}"}`,
    headers: { "content-type": "application/json", ...headers },
    method: "POST",
  });

onSqlite(InstallationWithOwner, (it) => {
  it.effect("each address gets three sign-ins in ten seconds", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const guesser = yield* openBrowser();

      const statuses = yield* Effect.replicateEffect(
        guesser.signIn(user.email, newPassword),
        4
      );

      const other = yield* openBrowser();
      const statusElsewhere = yield* other.signIn(user.email);

      assert.deepStrictEqual(statuses, [
        unauthorized,
        unauthorized,
        unauthorized,
        tooManyRequests,
      ]);

      assert.strictEqual(statusElsewhere, ok);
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
        (claimed) => wrongSignIn(user.email, { "x-louver-client-ip": claimed }),
        { concurrency: 1 }
      );

      assert.strictEqual(statuses.at(-1), tooManyRequests);

      assert.strictEqual(withoutProxy.at(-1)?.status, tooManyRequests);
    })
  );

  it.effect("no session says where somebody signed in", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { sessions } = yield* AuthTables;
      const { user } = yield* join();
      const address = "203.0.113.77";
      const program = "Firefox";

      const { signIn } = yield* openBrowser({
        "user-agent": program,
        "x-test-ip": address,
      });

      const status = yield* signIn(user.email);

      const rows = yield* db
        .select()
        .from(sessions)
        .where(eq(sessions.userId, user.id));

      const stored = Arr.join(
        Arr.flatMap(rows, (row) => Arr.map(Record.values(row), String)),
        " "
      );

      assert.strictEqual(status, ok);

      assert.lengthOf(rows, 2);

      assert.notInclude(stored, address);

      assert.notInclude(stored, program);
    }).pipe(Effect.provide(AuthTables.layer))
  );

  it.effect.each([
    { headers: {}, name: "no address" },
    {
      headers: { "x-forwarded-for": "2001:db8:1::1, 2001:db8:2::1" },
      name: "several addresses",
    },
  ])("a proxy that sends $name is worth one warning", ({ headers }) =>
    Effect.gen(function* () {
      const lines = yield* Log;

      yield* Effect.replicateEffect(
        handleDirectly("/get-session", { headers }),
        2
      );

      assert.strictEqual(lines.length, 1);

      assert.include(lines[0], "CLIENT_IP_HEADER");
    }).pipe(
      Effect.provide(
        Layer.merge(
          Log.layer,
          Auth.layer({ baseUrl, clientIpHeader: "x-forwarded-for" })
        )
      )
    )
  );

  it.effect("every address that a user can have is one to sign in with", () =>
    Effect.gen(function* () {
      const emails = yield* Arbitrary.sampleEffect(
        Arbitrary.schema(EmailSchema),
        { count: 10 }
      );

      const statuses = yield* Effect.forEach(
        emails,
        (email) => Effect.flatMap(openBrowser(), ({ signIn }) => signIn(email)),
        { concurrency: "unbounded" }
      );

      assert.deepStrictEqual(
        Arr.filter(emails, (_, index) => statuses[index] !== unauthorized),
        []
      );
    })
  );

  it.effect("reads no more than a sign-in can need", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const { signIn } = yield* openBrowser();
      const huge = Redacted.make(Str.repeat("x", 100_000));
      const status = yield* signIn(user.email, huge);

      assert.strictEqual(status, tooLarge);
    })
  );

  it.effect("the trace of a sign-in shows what it reads", () =>
    Effect.gen(function* () {
      const { user } = yield* Owner;
      const statements = yield* statementsOf(wrongSignIn(user.email));

      assert.include(Arr.join(statements, ";"), "louver_rate_limits");
    })
  );

  it.effect("a path cannot hide an endpoint that stays closed", () =>
    Effect.gen(function* () {
      const { body } = yield* handleDirectly("/get-session", {}, "/ok");

      assert.isNull(body);
    })
  );
});
