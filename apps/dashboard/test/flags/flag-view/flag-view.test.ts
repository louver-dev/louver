import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { mira } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import {
  createNightCheckout,
  flagPage,
  goToNightCheckout,
  withNewCheckout,
} from "../../setup/new-checkout.ts";

const { role } = HtmlLocator;

const at = (url: string, start = withNewCheckout) => browserAt(url, start);

const back = role("link", { name: "Flags" }).pipe(
  Locator.inside(Locator.tag("main"))
);

const asViewer = { ...withNewCheckout, user: mira };

layer(at(flagPage, asViewer), { buildPerTest: true })(
  "the page of a flag",
  (it) => {
    it.effect(
      "says a viewer who gets what, and lets nobody change it by chance",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app
            .expect(role("heading", { name: "New checkout" }))
            .toExist();

          yield* app.expect(Locator.text("Person is ann")).toExist();

          yield* app.expect(Locator.text("Segment is Beta testers")).toExist();

          yield* app
            .expect(role("group", { name: "Rule 1 serves" }))
            .toHaveText("On12.5%Off87.5%");

          yield* app.expect(role("switch")).toBeAbsent();

          yield* app
            .expect(role("button", { name: "Edit details" }))
            .toBeAbsent();

          yield* app.expect(role("button", { name: "Delete" })).toBeAbsent();

          yield* app
            .expect(
              Locator.text(
                "You can only read this project. Ask an admin for a higher role."
              )
            )
            .toExist();
        })
    );
  }
);

layer(at(`${flagPage}?view=history`), { buildPerTest: true })(
  "the history of a flag",
  (it) => {
    it.effect("says what each change was", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("link", { name: "History 2" }))
          .toHaveAttribute("aria-current", "true");

        yield* app.expect(Locator.text("New rule at place 1")).toExist();

        yield* app.expect(Locator.text("Flag turned on")).toExist();
      })
    );
  }
);

layer(at(`${flagPage}?env=staging&view=variants`), { buildPerTest: true })(
  "a flag in another environment",
  (it) => {
    it.effect("keeps the environment in every link", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text("Not configured in Staging yet"))
          .toExist();

        yield* app.expect(role("cell", { name: "true" })).toExist();

        yield* app
          .expect(role("link", { name: "Rules" }))
          .toHaveAttribute("href", `${flagPage}?env=staging`);

        yield* app
          .expect(back)
          .toHaveAttribute("href", "/projects/kiosk/flags?env=staging");
      })
    );
  }
);

layer(at("/projects/kiosk/flags?query=check"), { buildPerTest: true })(
  "the way back from a flag",
  (it) => {
    it.effect("leads to the list as it was", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.submit(role("searchbox"));

        yield* app
          .expect(back)
          .toHaveAttribute("href", "/projects/kiosk/flags?query=check");
      })
    );
  }
);

layer(at("/projects/kiosk/flags/flag-9"), { buildPerTest: true })(
  "a flag that is not there",
  (it) => {
    it.effect("says so and leads to the list", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("heading", { name: "This flag does not exist" }))
          .toExist();

        yield* app
          .expect(role("link", { name: "Show all flags" }))
          .toHaveAttribute("href", "/projects/kiosk/flags");
      })
    );
  }
);

layer(at("/projects/kiosk/flags"), { buildPerTest: true })(
  "a flag that is newer than the list in the tab",
  (it) => {
    it.effect("is not called missing while the tab connects again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(role("link", { name: "New checkout" })).toExist();

        yield* Ref.set(server, "deaf");

        yield* TestClock.adjust("1 minute");

        yield* createNightCheckout;

        yield* app.expect(role("link", { name: "New checkout" })).toExist();

        yield* goToNightCheckout;

        yield* app.expect(role("button", { name: "Project Kiosk" })).toExist();

        yield* app
          .expect(role("heading", { name: "This flag does not exist" }))
          .toBeAbsent();

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app
          .expect(role("heading", { name: "Night checkout" }))
          .toExist();
      })
    );
  }
);
