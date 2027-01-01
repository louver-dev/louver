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

import { openBrowser, owner, password, startApp } from "#test/setup/app.ts";

const typed = "typed";
const longestBody = 1_048_576;

const decodeEntry = Schema.decodeEffect(
  Schema.fromJsonString(
    Schema.Struct({
      error: Schema.optionalKey(Schema.Struct({ message: Schema.String })),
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

      yield* client.post(`/louver/sdk/flags;${typed}`, {
        body: HttpBody.text(Str.repeat(longestBody + 1)("a")),
      });

      const lines = yield* Queue.takeN(logs, 9);

      const entries = yield* Effect.forEach(
        lines,
        (line) => decodeEntry(line),
        { concurrency: 1 }
      );

      assert.notInclude(Arr.join(lines, "\n"), typed);

      const ids = Arr.map(entries, ({ requestId }) => requestId);

      assert.lengthOf(Arr.dedupe(ids), ids.length);

      const answers = Arr.map(entries, (entry) =>
        Struct.omit(entry, ["requestId"])
      );

      assert.deepStrictEqual(answers, [
        { path: "/louver/rpc" },
        { path: "/*" },
        { path: "/*" },
        { path: "/assets/:name" },
        { path: "unknown" },
        { path: "/louver/rpc" },
        { path: "/*" },
        {
          error: { message: "Invalid callbackURL" },
          path: "/louver/auth/sign-in/email",
        },
        { path: "/louver/sdk/flags" },
      ]);
    })
  );
});
