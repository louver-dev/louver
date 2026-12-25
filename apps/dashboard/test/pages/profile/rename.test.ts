import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { lena } from "../../setup/kiosk.ts";

const account = (name: string) => HtmlLocator.role("button", { name });
const name = HtmlLocator.label("Name");
const save = HtmlLocator.role("button", { name: "Save name" });
const newName = "Lena Hartwig";

layer(browserAt("/profile", { isSignedIn: true }), { buildPerTest: true })(
  "Rename",
  (it) => {
    it.effect("changes the name everywhere", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(name).toHaveValue(lena.name);

        yield* app.type(name, "  ");

        yield* app.click(save);

        yield* app
          .expect(HtmlLocator.role("alert"))
          .toHaveText("Enter your name.");

        yield* app.type(name, newName);

        yield* app.click(save);

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* app.expect(account(newName)).toExist();
      })
    );
  }
);
