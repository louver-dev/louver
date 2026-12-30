import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt, openApp } from "../../setup/browser.ts";
import { kiosk } from "../../setup/kiosk.ts";
import { ServerCalls, ServerMood } from "../../setup/louver/server-mood.ts";
import { asSomebodyElse } from "../../setup/segment-config.ts";

const { role } = HtmlLocator;
const search = role("combobox", { name: "Go to a flag" });

const names = ["Apple Pay", "New checkout", "Old checkout"];

const flags = Arr.map(names, (name, index) =>
  flagOf(index + 1, { name: NameSchema.make(name) })
);

const auditLog = browserAt("/projects/kiosk/audit-log", {
  flags,
  isSignedIn: true,
});

const option = (name: string) =>
  role("option", { name: new RegExp(name, "u") });

const noAnswer = Locator.text("Louver does not answer. Check your connection.");

const openSearch = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(search);

  yield* app.expect(option("Apple Pay")).toExist();

  return app;
});

layer(auditLog, { buildPerTest: true })(
  "the open search beside a page",
  (it) => {
    it.effect("shows what somebody else changes", () =>
      Effect.gen(function* () {
        const app = yield* openSearch;

        yield* asSomebodyElse((louver) =>
          louver["flags.delete"]({
            flagId: flagOf(1).id,
            projectId: kiosk.id,
          })
        );

        yield* app.expect(option("Apple Pay")).toBeAbsent();

        yield* app.expect(option("New checkout")).toExist();
      })
    );

    it.effect("searches by itself when the server is there again", () =>
      Effect.gen(function* () {
        const app = yield* openSearch;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "old");

        yield* app.expect(noAnswer).toExist();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("2 seconds");

        yield* app.expect(option("Old checkout")).toExist();

        yield* app.expect(search).toHaveValue("old");
      })
    );

    it.effect("does not ask a lost server again while nobody sees it", () =>
      Effect.gen(function* () {
        const app = yield* openSearch;
        const mood = yield* ServerMood;
        const calls = yield* ServerCalls;

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "old");

        yield* app.expect(noAnswer).toExist();

        yield* TestHost.setVisible(false);

        yield* TestClock.adjust("2 seconds");

        yield* Ref.set(calls, []);

        yield* TestClock.adjust("10 minutes");

        const whileHidden = yield* Ref.get(calls);

        expect(whileHidden).not.toContain("flags.hits");

        yield* Ref.set(mood, "well");

        yield* TestHost.setVisible(true);

        yield* TestClock.adjust("1 minute");

        yield* app.expect(option("Old checkout")).toExist();
      })
    );
  }
);
