import { assert, describe, it } from "@effect/vitest";
import { UserIdSchema, UserSchema } from "@louver/contracts/user/user";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as References from "effect/References";

import { logAnswer } from "#auth/session/log-answer.ts";

const refused = HttpStatus.fromLiteral("BadRequest");
const callback = "https://assistant.test/callback";

const redirect = (address: string) =>
  new Response("", {
    headers: { location: address },
    status: HttpStatus.fromLiteral("Found"),
  });

const ada = UserSchema.make({
  id: UserIdSchema.make("ada"),
  name: "Ada",
  email: "ada@example.com",
  createdAt: DateTime.toDateUtc(DateTime.makeUnsafe(0)),
  owner: false,
  twoFactorEnabled: false,
});

const linesOf = Effect.fnUntraced(function* (
  path: string,
  answer: Response,
  signedIn: Option.Option<typeof UserSchema.Type> = Option.none()
) {
  const lines: (typeof References.CurrentLogAnnotations.Service)[] = [];

  const logger = Logger.make(({ fiber }) => {
    lines.push(fiber.getRef(References.CurrentLogAnnotations));
  });

  yield* logAnswer(path, answer, signedIn).pipe(
    Effect.provide(Logger.layer([logger]))
  );

  return lines;
});

describe(logAnswer, () => {
  it.effect.each([
    { address: `${callback}?error=mine&error=invalid_scope` },
    { address: `${callback}?search=a?b&error=invalid_scope` },
    { address: `${callback}#error=invalid_scope` },
    { address: `${callback}?code=mine&error=invalid_scope` },
    { address: "https://assistant.test/sign-in?error=invalid_scope" },
  ])("finds the error that Better Auth added to $address", ({ address }) =>
    Effect.gen(function* () {
      const lines = yield* linesOf("/oauth2/authorize", redirect(address));

      assert.deepStrictEqual(lines, [{ failure: "invalid_scope" }]);
    })
  );

  it.effect.each([
    { address: `${callback}?error=typed`, path: "/oauth2/authorize" },
    {
      address: `${callback}?error=invalid_client&code=new`,
      path: "/oauth2/consent",
    },
    { address: "/consent?error=server_error", path: "/oauth2/authorize" },
    { address: "/sign-in?error=server_error", path: "/oauth2/authorize" },
    { address: `${callback}?error=server_error`, path: "/sign-in/email" },
  ])("sees no refusal in $path to $address", ({ address, path }) =>
    Effect.gen(function* () {
      const lines = yield* linesOf(path, redirect(address));

      assert.deepStrictEqual(lines, []);
    })
  );

  it.effect("has the reason of an old address of a sign-in, but no text", () =>
    Effect.gen(function* () {
      const answers = yield* Effect.forEach(
        [{ error: "invalid_signature" }, { error: "typed" }, { code: "typed" }],
        (body) =>
          linesOf("/sign-in/email", Response.json(body, { status: refused })),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(answers, [
        [{ failure: "invalid_signature" }],
        [{}],
        [{}],
      ]);
    })
  );

  it.effect("names who was signed in, but not if somebody signs in", () =>
    Effect.gen(function* () {
      const lines = yield* Effect.forEach(
        ["/change-password", "/sign-in/email"],
        (path) =>
          linesOf(
            path,
            new Response("", { status: refused }),
            Option.some(ada)
          ),
        { concurrency: 1 }
      );

      assert.deepStrictEqual(lines, [
        [{ user: { id: ada.id, name: "Ada" } }],
        [{}],
      ]);
    })
  );
});
