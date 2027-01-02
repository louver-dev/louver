import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { authorize, slowWebsite } from "#test/setup/assistant.ts";
import {
  Owner,
  join,
  openBrowser,
  password,
} from "#test/setup/installation.ts";
import { Services } from "#test/setup/user/connected-user.ts";

onSqlite(Services, (it) => {
  it.effect(
    "other people can save while a sign-in waits for the website of an assistant",
    () =>
      Effect.gen(function* () {
        const { createLink, user: owner } = yield* Owner;
        const { user } = yield* join();
        const { client, post } = yield* openBrowser();
        const website = yield* slowWebsite;
        const signInPage = yield* authorize(client);
        const [, query = ""] = Str.split(signInPage, "?");

        yield* website.hold();

        const signIn = yield* Effect.forkChild(
          post("/sign-in/email", {
            email: user.email,
            oauth_query: query,
            password: Redacted.value(password),
          })
        );

        yield* website.asked;

        yield* createLink(owner.id);

        yield* website.answer;

        const status = yield* Fiber.join(signIn);

        assert.strictEqual(status, HttpStatus.fromLiteral("Ok"));
      })
  );
});
