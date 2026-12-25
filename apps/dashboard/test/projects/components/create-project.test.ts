import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { PageLoads, browserAt, openApp } from "../../setup/browser.ts";
import { kiosk, lena } from "../../setup/kiosk.ts";

const alert = HtmlLocator.role("alert");
const heading = (name: string) => HtmlLocator.role("heading", { name });
const key = HtmlLocator.label("Key", { exact: false });
const name = HtmlLocator.label("Name");
const submit = HtmlLocator.role("button", { name: "Create project" });

const empty = { isSignedIn: true, projects: [] };

layer(browserAt("/", empty), { buildPerTest: true })(
  "an installation without a project",
  (it) => {
    it.effect("creates the first project and opens it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(name, "Other");

        yield* app.type(key, "my kiosk");

        yield* app.click(submit);

        yield* app
          .expect(alert)
          .toHaveText("Use letters, digits, dots, underscores and hyphens.");

        yield* app.type(key, kiosk.key);

        yield* app.click(submit);

        yield* app
          .expect(alert)
          .toHaveText("Another project already has this key.");

        yield* app.type(name, kiosk.name);

        yield* app.click(submit);

        yield* app.expect(heading("Flags")).toExist();
      })
    );

    it.effect("leads to the sign-in when the session is over", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* app.type(name, kiosk.name);

        yield* app.type(key, kiosk.key);

        yield* HttpClient.post("/louver/auth/sign-out");

        yield* app.click(submit);

        assert.include(loads.all(), "/sign-in?next=%2F");

        yield* app.expect(alert).toBeAbsent();
      })
    );
  }
);

const guest = { ...empty, user: { ...lena, owner: false } };

layer(browserAt("/", guest), { buildPerTest: true })(
  "a user without a project",
  (it) => {
    it.effect("learns whom to ask", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(heading("No project yet")).toExist();

        yield* app.expect(submit).toBeAbsent();
      })
    );
  }
);
