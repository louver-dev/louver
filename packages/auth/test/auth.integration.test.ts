import { assert } from "@effect/vitest";
import { EmailSchema } from "@louver/contracts/user";
import { onEachDatabase } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import { Arbitrary, Effect, Redacted } from "effect";
import { HttpStatus } from "effect/http";

import {
  Owner,
  Rpcs,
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

const newPassword = Redacted.make("another good password");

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

      assert.strictEqual(statuses.at(-1), tooManyRequests);
    })
  );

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
