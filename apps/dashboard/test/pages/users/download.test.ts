import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestFiles from "effect/ui/html/testing/TestFiles";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import type { openApp } from "#test/setup/browser.ts";
import { browserAt, openUsers } from "#test/setup/browser.ts";
import { tom } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading, menuItem } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const question = HtmlLocator.role("alertdialog", {
  name: "Download the data of Tom Keller?",
});

const confirm = button("Download data").pipe(Locator.inside(question));

const ask = Effect.fnUntraced(function* (app: Effect.Success<typeof openApp>) {
  yield* app.click(button(`Actions for ${tom.name}`));

  yield* app.click(menuItem("Download data"));
});

const users = Layer.suspend(() =>
  Layer.merge(browserAt("/users", { isSignedIn: true }), TestFiles.layer)
);

layer(users, { buildPerTest: true })("the data of somebody else", (it) => {
  it.effect("comes after a question, and the log says so", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;
      const files = yield* TestFiles.TestFiles;

      const router = yield* Router.Router;
      const entry = `Lena Hofmann asked for the data that Louver stores about ${tom.name}.`;

      yield* router.navigate("/audit-log");

      yield* app.expect(Locator.text(entry)).toBeAbsent();

      yield* router.navigate("/users");

      yield* ask(app);

      yield* app.click(confirm);

      yield* app.expect(question).toBeAbsent();

      yield* router.navigate("/audit-log");

      yield* app.expect(Locator.text(entry)).toExist();

      const [file] = files.downloads();

      assert.strictEqual(file?.name, "louver-data-1970-01-01.json");
    })
  );

  it.effect("does not come after the owner closed the question", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;
      const files = yield* TestFiles.TestFiles;
      const mood = yield* ServerMood;

      yield* ask(app);

      yield* Ref.set(mood, "late");

      yield* app.click(confirm);

      yield* app.click(button("Cancel").pipe(Locator.inside(question)));

      yield* TestClock.adjust("1 minute");

      assert.lengthOf(files.downloads(), 0);
    })
  );

  it.effect("says why it does not come", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;
      const mood = yield* ServerMood;

      const problem = HtmlLocator.role("alert").pipe(Locator.inside(question));

      yield* ask(app);

      yield* Ref.set(mood, "gone");

      yield* app.click(confirm);

      yield* app
        .expect(problem)
        .toHaveText("Louver does not answer. Try again in a moment.");

      yield* Ref.set(mood, "well");

      yield* asSomebodyElse((louver) =>
        louver["users.remove"]({ userId: tom.id })
      );

      yield* Ref.set(mood, "late");

      yield* app.click(confirm);

      yield* app.expect(problem).toHaveText("");

      yield* TestClock.adjust("1 minute");

      yield* app
        .expect(problem)
        .toHaveText("This account does not exist any more.");

      yield* app.click(button("Cancel").pipe(Locator.inside(question)));

      yield* app.expect(heading(/^All users/u)).toBeFocused();

      yield* app.expect(button(`Actions for ${tom.name}`)).toBeAbsent();
    })
  );
});
