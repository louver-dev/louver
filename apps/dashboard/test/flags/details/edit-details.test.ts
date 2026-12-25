import { layer } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { jonas, mira } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { flagOf } from "../../setup/overview.ts";

const { label, role } = HtmlLocator;

const alert = role("alert");
const description = label("Description", { exact: false });
const dialog = role("dialog", { name: "Edit details" });
const name = label("Name");
const open = role("button", { name: "Edit details" });
const save = role("button", { name: "Save details" });
const tags = label("Tags");

const start = {
  ...withNewCheckout,
  flags: [
    ...(withNewCheckout.flags ?? []),
    flagOf(2, { tags: ["payment", "search"] }),
  ],
};

const rivalDetails = {
  description: DescriptionSchema.make("Pay on one page."),
  name: NameSchema.make("Fast checkout"),
};

layer(browserAt(flagPage, start), { buildPerTest: true })(
  "the details of a flag",
  (it) => {
    it.effect("change in every environment, with tags of other flags", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, "One-page checkout");

        yield* app.type(tags, "shop, pay");

        yield* app.click(role("button", { name: "payment" }));

        yield* app.expect(tags).toHaveValue("shop, payment");

        yield* app.expect(tags).toBeFocused();

        yield* app.change(label("Maintainer"), "");

        yield* app.click(save);

        yield* eventually(app.expect(dialog).toBeAbsent());

        yield* eventually(
          app.expect(role("heading", { name: "One-page checkout" })).toExist()
        );

        yield* app.expect(Locator.text("shop, payment")).toExist();
      })
    );

    it.effect("keep what the person types while the server saves", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(open);

        yield* app.type(name, "One-page checkout");

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.type(description, "Typed too late");

        yield* TestClock.adjust("11 seconds");

        yield* Ref.set(mood, "well");

        yield* eventually(
          app
            .expect(role("status").pipe(Locator.inside(dialog)))
            .toHaveText(
              "Saved, except for what you have changed since then. Save again to keep it."
            )
        );

        yield* app.expect(description).toHaveValue("Typed too late");

        yield* app.click(save);

        yield* eventually(app.expect(dialog).toBeAbsent());

        yield* app.expect(Locator.text("Typed too late")).toExist();
      })
    );

    it.effect("are saved although the answer gets lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(open);

        yield* app.type(tags, "shop,pay");

        yield* Ref.set(mood, "mute");

        yield* app.click(save);

        yield* eventually(app.expect(dialog).toBeAbsent());

        yield* app.expect(Locator.text("shop, pay")).toExist();
      })
    );

    it.effect("say which variant is still in use", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.click(role("radio", { name: "Own variants" }));

        yield* app.type(label("Name of variant 2"), "old");

        yield* app.click(save);

        yield* eventually(
          app
            .expect(alert.pipe(Locator.inside(dialog)))
            .toHaveText(
              "The variant off is still in use in Production. Take it out there first."
            )
        );
      })
    );
  }
);

layer(browserAt(flagPage, { ...start, rivalDetails }), { buildPerTest: true })(
  "the details that somebody else saves first",
  (it) => {
    it.effect("stay, unless the person changed the same and saves again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, "One-page checkout");

        yield* app.click(save);

        yield* eventually(
          app.expect(description).toHaveValue("Pay on one page.")
        );

        yield* app.expect(name).toHaveValue("One-page checkout");

        yield* app
          .expect(role("status").pipe(Locator.inside(dialog)))
          .toHaveText(
            "While you were writing, somebody else changed this as well. If you save, your version applies:Name, now Fast checkout"
          );

        yield* app.click(save);

        yield* eventually(
          app.expect(role("heading", { name: "One-page checkout" })).toExist()
        );
      })
    );
  }
);

layer(browserAt(flagPage, { ...start, isForAdmins: true, user: jonas }))(
  "the details of a flag in an environment for admins",
  (it) => {
    it.effect("name the environment that an editor cannot change", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.click(label("Also for browsers", { exact: false }));

        yield* app.click(save);

        yield* eventually(
          app
            .expect(alert.pipe(Locator.inside(dialog)))
            .toHaveText(
              "Only admins can change flags in Production. You can still change the name, the description, the tags and the maintainer."
            )
        );
      })
    );
  }
);

layer(browserAt(flagPage, { ...start, user: mira }), { buildPerTest: true })(
  "the details for a viewer",
  (it) => {
    it.effect("cannot change", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();

        yield* app.expect(open).toBeAbsent();

        yield* app.expect(role("button", { name: "Delete" })).toBeAbsent();
      })
    );
  }
);
