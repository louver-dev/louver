import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestGlobalEvents from "effect/ui/html/testing/TestGlobalEvents";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { ServerErrorNews, asChange } from "#dashboard/api/server-error-news.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood, brokenRequestId } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

const copy = (requestId: string) => button(`Copy: ${requestId}`);
const close = button("Close the message");
const search = HtmlLocator.role("combobox", { name: "Go to a flag" });

const open = Effect.gen(function* () {
  const app = yield* openApp;
  const { report } = yield* ServerErrorNews;

  return { app, report };
});

layer(browserAt("/sign-in"), { buildPerTest: true })(
  "an error of the server",
  (it) => {
    it.effect("shows once while the page keeps asking", () =>
      Effect.gen(function* () {
        const { app, report } = yield* open;
        const message = Locator.text(/^An error happened on the server\./u);

        yield* report("first-id");

        yield* report("second-id");

        yield* app.expect(copy("first-id")).toExist();

        yield* app.expect(message).toHaveCount(1);

        yield* app.click(close);

        yield* report("third-id");

        yield* app.expect(close).toBeAbsent();
      })
    );

    it.effect("shows again when the person tries again", () =>
      Effect.gen(function* () {
        const server = yield* ServerMood;

        yield* Ref.set(server, "broken");

        const app = yield* openApp;

        yield* app.click(close);

        yield* app.click(button("Try again"));

        yield* app.expect(copy(brokenRequestId)).toExist();
      })
    );

    it.effect("shows again when a change fails", () =>
      Effect.gen(function* () {
        const { app, report } = yield* open;

        yield* report("read-id");

        yield* report("first-change-id").pipe(asChange);

        yield* app.expect(copy("first-change-id")).toExist();

        yield* app.click(close);

        yield* report("second-change-id").pipe(asChange);

        yield* app.expect(copy("second-change-id")).toExist();

        yield* app.expect(close).toHaveCount(1);
      })
    );

    it.effect("keeps the ID of a failed change when the page loads again", () =>
      Effect.gen(function* () {
        const { app, report } = yield* open;

        yield* report("change-id").pipe(asChange);

        yield* report("read-id");

        yield* app.expect(copy("change-id")).toExist();

        yield* app.expect(close).toHaveCount(1);
      })
    );

    it.effect("shows on another page while an older one is open", () =>
      Effect.gen(function* () {
        const { app, report } = yield* open;
        const router = yield* Router.Router;

        yield* report("change-id").pipe(asChange);

        yield* router.navigate("/set-password");

        yield* report("read-id");

        yield* app.expect(copy("read-id")).toExist();
      })
    );

    it.effect("shows again on another page", () =>
      Effect.gen(function* () {
        const { app, report } = yield* open;
        const router = yield* Router.Router;

        yield* report("first-id");

        yield* app.click(close);

        yield* router.navigate("/set-password");

        yield* report("second-id");

        yield* app.expect(copy("second-id")).toExist();
      })
    );
  }
);

layer(
  browserAt("/projects/kiosk/segments", { isSignedIn: true }).pipe(
    Layer.provideMerge(TestGlobalEvents.layer)
  ),
  { buildPerTest: true }
)("an error in the search", (it) => {
  it.effect("shows again when the person opens the search again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* Ref.set(server, "broken");

      yield* app.press("k", { ctrl: true });

      yield* app.click(close);

      yield* app.keydown(search, "Escape");

      yield* app.press("k", { ctrl: true });

      yield* app.expect(copy(brokenRequestId)).toExist();
    })
  );
});

layer(browserAt("/profile", { isSignedIn: true }))(
  "an error in one part of a page",
  (it) => {
    it.effect("shows again when the person loads only this part again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const server = yield* ServerMood;

        yield* Ref.set(server, "broken");

        yield* router.navigate("/users");

        yield* app.click(close);

        yield* TestClock.adjust("1 minute");

        yield* app.expect(close).toBeAbsent();

        yield* app.click(button("Try again"));

        yield* app.expect(copy(brokenRequestId)).toExist();
      })
    );
  }
);
