import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { changeElsewhere } from "../../setup/away.ts";
import { browserAt, openApp, openUsers } from "../../setup/browser.ts";
import { lena } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const account = (name: string) => HtmlLocator.role("button", { name });
const name = HtmlLocator.label("Name");
const save = HtmlLocator.role("button", { name: "Save name" });

const row = (person: string) =>
  HtmlLocator.role("row", { name: new RegExp(person, "u") });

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

    it.effect("follows a new name from another tab", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* changeElsewhere((louver) =>
          louver["users.rename"]({ name: NameSchema.make(newName) })
        );

        yield* app.expect(account(newName)).toExist();

        yield* app.expect(name).toHaveValue(newName);
      })
    );

    it.effect("keeps the old name that a person typed again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.type(name, newName);

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.type(name, lena.name);

        yield* TestClock.adjust("30 seconds");

        yield* app.expect(account(newName)).toExist();

        yield* app.expect(name).toHaveValue(lena.name);
      })
    );

    it.effect("does not call a name saved that came after the save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.type(name, newName);

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.type(name, "Lena H.");

        yield* TestClock.adjust("30 seconds");

        yield* app.expect(account(newName)).toExist();

        yield* app.expect(Locator.text("Name saved.")).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the name of somebody who has just seen the list of users",
  (it) => {
    it.effect("is new there too", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const router = yield* Router.Router;

        yield* app.expect(row(lena.name)).toExist();

        yield* router.navigate("/profile");

        yield* app.type(name, newName);

        yield* app.click(save);

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* router.navigate("/users");

        yield* app.expect(row(newName)).toExist();
      })
    );

    it.effect("is new there too after the person left the page early", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const router = yield* Router.Router;
        const mood = yield* ServerMood;

        yield* router.navigate("/profile");

        yield* app.type(name, newName);

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* router.navigate("/users");

        yield* app.expect(name).toBeAbsent();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(row(newName)).toExist();
      })
    );
  }
);
