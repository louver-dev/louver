import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HttpBody from "effect/http/HttpBody";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import {
  openBrowser,
  owner,
  password,
  setUpOwner,
  startApp,
} from "#test/setup/app.ts";

const typed = "typed";
const longestBody = 1_048_576;

const decodeEntry = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
      failure: Schema.optionalKey(Schema.String),
      level: Schema.String,
      path: Schema.String,
      requestId: Schema.String,
    })
  )
);

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("has nothing that somebody typed into an address", () =>
    Effect.gen(function* () {
      const { href, logs } = yield* startApp();
      const { client, post } = yield* openBrowser(href);

      yield* client.get(`/projects/${typed}/flags?query=${typed}`);

      yield* client.get(`/louver/auth/reset-password/${typed}`);

      yield* client.get(`/assets/${typed}`);

      yield* post(`/${typed}`, {});

      yield* client.get("/mails", { headers: { "x-request-id": typed } });

      yield* post("/louver/auth/sign-in/email", {
        callbackURL: `https://${typed}.example.com`,
        email: owner.email,
        password: Redacted.value(password),
      });

      yield* client.post(`/louver/sdk/v1/flags;${typed}`, {
        body: HttpBody.text(Str.repeat(longestBody + 1)("a")),
      });

      yield* client.post("/louver/rpc", { body: HttpBody.text(typed) });

      const lines = yield* Queue.takeN(logs, 10);

      const entries = yield* Effect.forEach(
        lines,
        (line) => decodeEntry(line),
        { concurrency: 1 }
      );

      assert.notInclude(Arr.join(lines, "\n"), typed);

      const answers = Arr.map(entries, (entry) =>
        Struct.omit(entry, ["requestId"])
      );

      const level = "info";

      assert.deepStrictEqual(answers, [
        { level, path: "/louver/rpc" },
        { level, path: "/*" },
        { level, path: "/*" },
        { level, path: "/assets/:name" },
        { level, failure: "RouteNotFound", path: "unknown" },
        { level, path: "/louver/rpc" },
        { level, path: "/*" },
        {
          error: { message: "Invalid callbackURL" },
          failure: "INVALID_CALLBACK_URL",
          level: "warn",
          path: "/louver/auth/sign-in/email",
        },
        {
          failure: "RequestParseError",
          level: "warn",
          path: "/louver/sdk/v1/flags",
        },
        {
          failure: "The payload is not valid",
          level: "warn",
          path: "/louver/rpc",
        },
      ]);
    })
  );

  test.effect("answers with the id that its log entries have", () =>
    Effect.gen(function* () {
      const app = yield* startApp();
      const { client } = yield* setUpOwner(app);

      yield* Queue.takeN(app.logs, 2);

      const inBrowser = {
        "accept-encoding": "br",
        "sec-fetch-site": "same-origin",
      };

      const answers = yield* Effect.forEach(
        ["/mails", "/unknown", "/assets/unknown", "/louver/mcp"],
        (path) => client.get(path, { headers: inBrowser }),
        { concurrency: 1 }
      );

      const entries = yield* Queue.takeAll(app.logs).pipe(
        Effect.flatMap(
          Effect.forEach((line) => decodeEntry(line), { concurrency: 1 })
        )
      );

      const pages = Arr.filter(entries, ({ path }) => path !== "/louver/rpc");

      assert.deepStrictEqual(
        Arr.map(pages, ({ level, requestId }) => ({ level, requestId })),
        Arr.zipWith(
          answers,
          ["info", "info", "info", "warn"],
          ({ headers }, level) => ({
            level,
            requestId: headers["x-request-id"],
          })
        )
      );

      const ids = Arr.map(entries, ({ requestId }) => requestId);

      assert.isAbove(entries.length, pages.length);

      assert.lengthOf(Arr.dedupe(ids), answers.length);
    })
  );
});
