import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { authorize, authorizeParameters } from "@louver/auth/test-assistant";
import { expectedUserHeader } from "@louver/contracts/user/expected-user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import {
  openBrowser,
  owner,
  password,
  setUpOwner,
  startApp,
} from "#test/setup/app.ts";

const typed = "typed-by-somebody";
const refused = { message: "Better Auth refused the request" };
const level = "warn";

const decodeEntry = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      failure: Schema.optionalKey(Schema.String),
      level: Schema.String,
      requestLogs: Schema.Struct({ message: Schema.String }).pipe(
        Schema.Array,
        Schema.optionalKey
      ),
      user: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    })
  )
);

const start = Effect.gen(function* () {
  const app = yield* startApp();
  const browser = yield* setUpOwner(app);
  const { id } = yield* browser.rpc("users.current", undefined);
  const visitor = yield* openBrowser(app.href);

  yield* Queue.takeN(app.logs, 3);

  return {
    browser,
    visitor,
    user: { id, name: owner.name },
    entries: (count: number) =>
      Queue.takeN(app.logs, count).pipe(
        Effect.tap((lines) => {
          const log = Arr.join(lines, "\n");

          return Effect.sync(() => {
            assert.notInclude(log, typed);

            assert.notInclude(log, owner.email);
          });
        }),
        Effect.flatMap(
          Effect.forEach((line) => decodeEntry(line), { concurrency: 1 })
        )
      ),
  };
});

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("says why a sign-in failed, without what somebody typed", () =>
    Effect.gen(function* () {
      const { browser, entries, user, visitor } = yield* start;

      yield* visitor.post("/louver/auth/sign-in/email", {
        email: `${typed}@example.com`,
        password: Redacted.value(password),
      });

      yield* visitor.post("/louver/auth/sign-in/email", {
        email: owner.email,
        password: typed,
      });

      yield* browser.post(
        "/louver/auth/change-password",
        { currentPassword: typed, newPassword: Redacted.value(password) },
        { [expectedUserHeader]: user.id }
      );

      const failure = "INVALID_EMAIL_OR_PASSWORD";

      const lines = yield* entries(3);

      assert.deepStrictEqual(lines, [
        {
          failure,
          level,
          requestLogs: [
            {
              message:
                "Nobody has this email, or the person has not set a password yet",
            },
            refused,
          ],
        },
        {
          failure,
          level,
          requestLogs: [{ message: "Wrong password" }, refused],
        },
        {
          level,
          user,
          failure: "INVALID_PASSWORD",
          requestLogs: [refused],
        },
      ]);
    })
  );

  test.effect.each([
    {
      acceptJson: false,
      change: { client_id: typed },
      error: "invalid_client",
    },
    { acceptJson: true, change: { client_id: typed }, error: "invalid_client" },
    {
      acceptJson: false,
      change: { code_challenge: "" },
      error: "invalid_request",
    },
    { acceptJson: false, change: { scope: typed }, error: "invalid_scope" },
    {
      acceptJson: false,
      change: { response_type: "token" },
      error: "unsupported_response_type",
    },
  ])(
    "says that an assistant got $error, with JSON: $acceptJson",
    ({ acceptJson, change, error }) =>
      Effect.gen(function* () {
        const { entries, visitor } = yield* start;

        yield* visitor.client.get("/louver/auth/oauth2/authorize", {
          acceptJson,
          urlParams: { ...authorizeParameters, ...change },
        });

        const lines = yield* entries(1);

        assert.deepStrictEqual(lines, [
          { level, failure: error, requestLogs: [refused] },
        ]);
      })
  );

  test.effect("says who signed in, also for an assistant", () =>
    Effect.gen(function* () {
      const { entries, user, visitor } = yield* start;

      const page = yield* authorize(visitor.client);

      yield* visitor.client.get("/louver/auth/oauth2/authorize", {
        urlParams: { ...authorizeParameters, error: "invalid_client" },
      });

      const [, query = ""] = Str.split(page, "?");

      const credentials = {
        email: owner.email,
        password: Redacted.value(password),
      };

      yield* visitor.post("/louver/auth/sign-in/email", {
        ...credentials,
        oauth_query: query,
      });

      yield* visitor.post("/louver/auth/sign-in/email", {
        ...credentials,
        callbackURL: `/louver/auth/error?error=invalid_client&search=${typed}`,
      });

      const lines = yield* entries(4);

      const signedIn = {
        user,
        level: "info",
        requestLogs: [{ message: "Signed in" }],
      };

      const accepted = { level: "info" };

      assert.deepStrictEqual(lines, [accepted, accepted, signedIn, signedIn]);
    })
  );
});
