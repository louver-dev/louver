import { assert } from "@effect/vitest";
import { Auth } from "@louver/auth/auth";
import { EmailSchema } from "@louver/contracts/user";
import { onEachDatabase } from "@louver/server/test-databases";
import * as Arbitrary from "effect/Arbitrary";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Redacted from "effect/Redacted";

import { Owner, baseUrl, openBrowser } from "../../setup/installation.ts";
import { InstallationWithOwner } from "../../setup/node.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");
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

  it.effect("a path cannot hide an endpoint that stays closed", () =>
    Effect.gen(function* () {
      const { body } = yield* handleDirectly("/get-session", {}, "/ok");

      assert.isNull(body);
    })
  );
});
