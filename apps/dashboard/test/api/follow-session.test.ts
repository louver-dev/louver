import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { LouverClient } from "../../src/api/services/louver-client.ts";
import { SessionNews, sessionNews } from "../../src/api/session-news.ts";
import { browserAt } from "../setup/browser.ts";
import { ServerMood } from "../setup/louver/server-mood.ts";

const client = LouverClient.layer.pipe(
  Layer.provideMerge(sessionNews),
  Layer.provideMerge(browserAt("/"))
);

layer(client)("a refused request", (it) => {
  it.effect("is news, but not when it asks who is signed in", () =>
    Effect.gen(function* () {
      const louver = yield* LouverClient;
      const { refused } = yield* SessionNews;
      const count = yield* Ref.make(0);
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "forgetful");

      yield* refused.pipe(
        Stream.runForEach(() => Ref.update(count, Num.increment)),
        Effect.forkScoped({ startImmediately: true })
      );

      yield* Effect.exit(louver["users.current"]());

      yield* TestClock.adjust("1 second");

      const newsAfterQuestion = yield* Ref.get(count);

      assert.strictEqual(newsAfterQuestion, 0);

      yield* Effect.exit(louver["projects.list"]());

      yield* TestClock.adjust("1 second");

      const newsAfterRefusal = yield* Ref.get(count);

      assert.strictEqual(newsAfterRefusal, 1);
    })
  );
});
