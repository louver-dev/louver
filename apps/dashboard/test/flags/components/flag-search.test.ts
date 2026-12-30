import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestGlobalEvents from "effect/ui/html/testing/TestGlobalEvents";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const { role } = HtmlLocator;

const search = role("searchbox", { name: "Search flags" });

const tagFilter = Locator.inside(
  role("group", { name: "Filter" }),
  role("button", { name: "Tag" })
);

const flagsPage = browserAt("/projects/kiosk/flags", {
  flags: [
    flagOf(1, { name: NameSchema.make("New checkout"), tags: ["Billing"] }),
    flagOf(2, { name: NameSchema.make("Old checkout"), tags: ["Kitchen"] }),
  ],
  isSignedIn: true,
});

const submitEarly = Effect.gen(function* () {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* app.click(tagFilter);

  yield* Ref.set(mood, "late");

  yield* app.focus(search);

  yield* app.type(search, "checkout");

  yield* app.submit(search);

  return app;
});

layer(flagsPage.pipe(Layer.provideMerge(TestGlobalEvents.layer)), {
  buildPerTest: true,
})("Enter before the answer", (it) => {
  it.effect("opens the best flag as soon as the answer is there", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;

      yield* submitEarly;

      expect(router.location().url).toBe(
        "/projects/kiosk/flags?query=checkout"
      );

      yield* lateAnswer;

      expect(router.location().url).toBe("/projects/kiosk/flags/flag-1");
    })
  );

  it.effect("opens nothing after the person asked for something else", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const app = yield* submitEarly;

      yield* app.click(role("checkbox", { name: "Kitchen 1" }));

      yield* lateAnswer;

      yield* app.expect(role("link", { name: "New checkout" })).toBeAbsent();

      yield* app.expect(role("link", { name: "Old checkout" })).toExist();

      expect(router.location().url).toBe(
        "/projects/kiosk/flags?query=checkout&tag=Kitchen"
      );
    })
  );

  it.effect("leaves the form open that the person went on to", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const app = yield* submitEarly;
      const name = role("textbox", { name: "Name" });

      yield* app.click(role("button", { name: "New flag" }));

      yield* app.focus(name);

      yield* app.type(name, "Night checkout");

      yield* lateAnswer;

      expect(router.location().url).toBe(
        "/projects/kiosk/flags?query=checkout"
      );

      yield* app.expect(name).toHaveValue("Night checkout");
    })
  );

  it.effect("opens nothing after the person went back to the text", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const app = yield* submitEarly;

      yield* app.press("k", { ctrl: true });

      yield* lateAnswer;

      expect(router.location().url).toBe(
        "/projects/kiosk/flags?query=checkout"
      );
    })
  );
});
