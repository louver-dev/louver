import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { LiveClient } from "#dashboard/api/services/live-client.ts";
import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  Refusal,
  SessionNews,
  sessionNews,
} from "#dashboard/api/session-news.ts";
import { browserAt } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const client = Layer.mergeAll(LiveClient.layer, LouverClient.layer).pipe(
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

      yield* Effect.exit(louver["projects.page"]({ query: "", rows: 10 }));

      yield* TestClock.adjust("1 second");

      const newsAfterRefusal = yield* Ref.get(count);

      assert.strictEqual(newsAfterRefusal, 1);
    })
  );

  it.effect("is news of the project also on the live connection", () =>
    Effect.gen(function* () {
      const { followVersion } = yield* LiveClient;
      const { refused } = yield* SessionNews;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "barred");

      const news = yield* refused.pipe(
        Stream.runHead,
        Effect.forkScoped({ startImmediately: true })
      );

      yield* followVersion({ projectId: kiosk.id }).pipe(
        Stream.runDrain,
        Effect.exit,
        Effect.forkScoped
      );

      yield* TestClock.adjust("1 second");

      const refusal = yield* Fiber.join(news);

      assert.deepStrictEqual(
        refusal,
        Option.some(Refusal.Project({ projectId: kiosk.id }))
      );
    })
  );
});
