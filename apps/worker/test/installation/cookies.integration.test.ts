import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type * as Cookies from "effect/http/Cookies";
import * as Ref from "effect/Ref";

import { setUpOwner, settings, startApp } from "#test/setup/app.ts";

it.layer(NodeHttpClient.layerUndici)((test) => {
  test.effect("two servers on one computer share no cookies", () =>
    Effect.gen(function* () {
      const cookies = yield* Ref.make<readonly Cookies.Cookie[]>([]);

      const [firstApp, secondApp] = yield* Effect.all(
        [
          startApp({ ...settings, APP_URL: "http://localhost:8080" }),
          startApp({ ...settings, APP_URL: "http://localhost:9000" }),
        ],
        { concurrency: 2 }
      );

      const first = yield* setUpOwner(firstApp, cookies);
      const second = yield* setUpOwner(secondApp, cookies);

      const languageOf = ({ client }: Pick<typeof first, "client">) =>
        client.get("/profile").pipe(
          Effect.flatMap(({ text }) => text),
          Effect.map(
            (page) => /<html[^>]* lang="(?<language>\w+)"/u.exec(page)?.[1]
          )
        );

      yield* first.post("/louver/preferences", {
        name: "language",
        value: "de",
      });

      const users = yield* Effect.forEach(
        [first, second],
        ({ rpc }) => rpc("users.current", undefined),
        { concurrency: 1 }
      );

      const languageOfFirst = yield* languageOf(first);
      const languageOfSecond = yield* languageOf(second);

      assert.lengthOf(users, 2);

      assert.strictEqual(languageOfFirst, "de");

      assert.strictEqual(languageOfSecond, "en");
    })
  );
});
