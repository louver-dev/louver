import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { kiosk, lena } from "../../setup/louver.ts";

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

        yield* app.expect(alert).toHaveText("Another project has this key.");

        yield* app.type(name, kiosk.name);

        yield* app.click(submit);

        yield* app.expect(heading("Flags")).toExist();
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
