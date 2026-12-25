import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "../setup/browser.ts";
import { lena } from "../setup/louver.ts";

const heading = (name: string) => HtmlLocator.role("heading", { name });
const missing = heading("This page does not exist");
const users = HtmlLocator.role("link", { name: "Users" });

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the users for an owner",
  (it) => {
    it.effect("opens", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(heading("Users")).toExist();

        yield* app.expect(users).toHaveAttribute("aria-current", "page");
      })
    );
  }
);

const guest = { isSignedIn: true, user: { ...lena, owner: false } };

layer(browserAt("/users", guest), { buildPerTest: true })(
  "the users for others",
  (it) => {
    it.effect("does not exist", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(missing).toExist();

        yield* app.expect(users).toBeAbsent();
      })
    );
  }
);

const unknown = browserAt("/projects/bakery/flags", { isSignedIn: true });

layer(unknown, { buildPerTest: true })("an unknown project", (it) => {
  it.effect("does not exist", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(missing).toExist();
    })
  );
});
