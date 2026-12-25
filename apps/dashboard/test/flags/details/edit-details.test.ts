import { layer } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { jonas, mira, tom } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import type { Mood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { flagOf } from "../../setup/overview.ts";

const { label, role } = HtmlLocator;

const alert = role("alert");
const description = label("Description", { exact: false });
const dialog = role("dialog", { name: "Edit details" });
const maintainer = label("Maintainer");
const name = label("Name");
const open = role("button", { name: "Edit details" });
const cancel = role("button", { name: "Cancel" });
const news = role("status").pipe(Locator.inside(dialog));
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

const newName = "One-page checkout";
const title = role("heading", { name: newName });

const loseLiveList = Effect.gen(function* () {
  yield* Ref.set(yield* ServerMood, "deaf");

  yield* TestClock.adjust("1 minute");
});

const findLiveList = Effect.gen(function* () {
  yield* Ref.set(yield* ServerMood, "well");

  yield* TestClock.adjust("1 minute");
});

const saveNewName = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  mood: Mood
) {
  yield* app.click(open);

  yield* app.type(name, newName);

  yield* Ref.set(yield* ServerMood, mood);

  yield* app.click(save);
});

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

        yield* app.change(maintainer, "");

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
            .expect(news)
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

    it.effect("are still being saved when the person opens them again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveNewName(app, "late");

        yield* app.click(cancel);

        yield* app.expect(dialog).toBeAbsent();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* app.type(description, "Typed after that");

        yield* TestClock.adjust("11 seconds");

        yield* eventually(
          app
            .expect(news)
            .toHaveText(
              "Saved, except for what you have changed since then. Save again to keep it."
            )
        );

        yield* app.expect(description).toHaveValue("Typed after that");
      })
    );

    it.effect("stay up to date while the live list is behind", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseLiveList;

        yield* saveNewName(app, "deaf");

        yield* eventually(app.expect(dialog).toBeAbsent());

        yield* app.expect(title).toBeAbsent();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.expect(news).toHaveText("");
      })
    );

    it.effect("stay open when the live list catches up after a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseLiveList;

        yield* saveNewName(app, "late");

        yield* Ref.set(yield* ServerMood, "deaf");

        yield* app.click(cancel);

        yield* TestClock.adjust("11 seconds");

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.expect(dialog).toExist();

        yield* app.expect(news).toHaveText("");
      })
    );

    it.effect("forget the error about a save that worked after all", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const error = alert.pipe(Locator.inside(dialog));

        yield* loseLiveList;

        yield* saveNewName(app, "mute");

        yield* eventually(app.expect(error).toExist());

        yield* app.click(cancel);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* app.expect(error).toBeAbsent();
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

const choice = (person: string) =>
  role("option", { name: person }).pipe(Locator.inside(maintainer));

layer(
  browserAt(flagPage, {
    ...withNewCheckout,
    flags: Arr.map(withNewCheckout.flags ?? [], (flag) => ({
      ...flag,
      maintainerId: tom.id,
    })),
    leaver: mira.id,
  }),
  { buildPerTest: true }
)("the maintainer of a flag", (it) => {
  it.effect("is somebody who can see the project, or stays", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.expect(maintainer).toHaveValue(tom.id);

      yield* eventually(app.expect(choice("Jonas Öztürk")).toExist());

      yield* app.change(maintainer, jonas.id);

      yield* app.expect(choice("Tom Keller")).toExist();

      yield* app.click(save);

      yield* eventually(app.expect(dialog).toBeAbsent());

      yield* app.click(open);

      yield* app.expect(choice("Lena Hofmann")).toExist();

      yield* app.expect(choice("Tom Keller")).toBeAbsent();
    })
  );

  it.effect("says at the field why the server refuses a person", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const refused = "This person cannot see the project. Choose another one.";

      yield* app.click(open);

      yield* eventually(app.expect(choice("Mira Baumann")).toExist());

      yield* app.change(maintainer, mira.id);

      yield* app.click(save);

      yield* eventually(app.expect(Locator.text(refused)).toExist());

      yield* app.expect(maintainer).toHaveAttribute("aria-invalid", "true");

      yield* app.change(maintainer, jonas.id);

      yield* app.expect(Locator.text(refused)).toBeAbsent();

      yield* app.click(save);

      yield* eventually(app.expect(dialog).toBeAbsent());
    })
  );
});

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
          .expect(news)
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
