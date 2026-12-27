import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";

import { browserAt, openApp } from "../setup/browser.ts";
import { ServerMood } from "../setup/louver/server-mood.ts";

layer(browserAt("/profile", { isSignedIn: true }))(
  "the title of a tab",
  (it) => {
    it.effect("says that the page loads, and then its name", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        const { root } = yield* openApp;

        assert.strictEqual(root.head().title, "Loading · Louver");

        yield* TestClock.adjust("1 minute");

        assert.strictEqual(root.head().title, "Profile · Louver");
      })
    );
  }
);
