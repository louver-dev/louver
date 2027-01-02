import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings";

const taken = Locator.text(/already has this/u).pipe(
  Locator.inside(role("dialog"))
);

const openNext = Effect.fnUntraced(function* (name: string, next: string) {
  const app = yield* openApp;

  yield* app.click(button("New environment"));

  yield* app.type(label("Name"), name);

  yield* closeEarly(app, button("Create environment"));

  yield* app.click(button("New environment"));

  yield* app.type(label("Name"), next);

  yield* lateAnswer;

  return app;
});

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "a new environment with a late answer",
  (it) => {
    it.effect("comes after its form closed, and the next one stays", () =>
      Effect.gen(function* () {
        const app = yield* openNext("Preview", "Canary");

        yield* app.expect(label("Name")).toHaveValue("Canary");

        yield* app.expect(role("row", { name: /Preview/u })).toExist();

        yield* app.expect(Locator.text(/^“Preview” is ready\./u)).toExist();
      })
    );

    it.effect(
      "closes a form that somebody filled in again like the first",
      () =>
        Effect.gen(function* () {
          const app = yield* openNext("Preview", "Preview");

          yield* app.expect(role("dialog")).toBeAbsent();

          yield* app.expect(Locator.text(/^“Preview” is ready\./u)).toExist();
        })
    );

    it.effect("says that a key was taken, also if no other form opens", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("New environment"));

        yield* app.type(label("Name"), "Staging");

        yield* closeEarly(app, button("Create environment"));

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^“Staging” was not created/u))
          .toExist();
      })
    );

    it.effect("says outside the next form that a key was taken", () =>
      Effect.gen(function* () {
        const app = yield* openNext("Staging", "Canary");

        yield* app.expect(label("Name")).toHaveValue("Canary");

        yield* app
          .expect(
            Locator.text(/^“Staging” was not created\. Another environment/u)
          )
          .toExist();

        yield* app.expect(taken).toBeAbsent();
      })
    );

    it.effect.each([
      { name: "Preview", news: /^“Preview” is ready\./u },
      { name: "Staging", news: /^“Staging” was not created\. Another/u },
    ])(
      "leaves the form as it is that changed after $name was sent",
      ({ name, news }) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(button("New environment"));

          yield* app.type(label("Name"), name);

          yield* app.type(label("Key"), "own-key");

          yield* Ref.set(mood, "late");

          yield* app.click(button("Create environment"));

          yield* app.type(label("Name"), "Canary");

          yield* lateAnswer;

          yield* app.expect(Locator.text(news)).toExist();

          yield* app.expect(label("Name")).toHaveValue("Canary");

          yield* app.expect(taken).toBeAbsent();
        })
    );
  }
);
