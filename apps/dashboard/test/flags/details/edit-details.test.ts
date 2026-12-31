import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveWhileSaving, returnMuchLater } from "#test/setup/away.ts";
import { browserAt } from "#test/setup/browser.ts";
import { bakery, jonas, kiosk, mira, tom } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  flagPage,
  replaceNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";
import {
  openPeople,
  personField,
  personIn,
  personSearch,
  pickPerson,
} from "#test/setup/pages/person-field.ts";

const { label, role } = HtmlLocator;

const { description, dialog, error, name, news, open, save } = detailsForm;

const maintainer = personField("Maintainer");
const tags = label("Tags");

const start = {
  ...withNewCheckout,
  flags: [
    ...(withNewCheckout.flags ?? []),
    flagOf(2, { tags: ["payment", "search"] }),
  ],
  projects: [kiosk, bakery],
};

const rivalDetails = {
  description: DescriptionSchema.make("Pay on one page."),
  name: NameSchema.make("Fast checkout"),
};

layer(browserAt(flagPage, start), { buildPerTest: true })(
  "the details of a flag",
  (it) => {
    it.effect("are saved, and can change, after a person left early", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.type(name, "One-page checkout");

        yield* leaveWhileSaving(app, ["Save details", "Cancel"]);

        yield* app.click(open);

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);

        yield* app.expect(name).toHaveValue("One-page checkout");
      })
    );

    it.effect.each(["silent", "gone"] as const)(
      "keep what the person typed when the flags do not load again: %s",
      (mood) =>
        Effect.gen(function* () {
          const app = yield* openDetails;
          const router = yield* Router.Router;
          const server = yield* ServerMood;

          yield* app.type(name, "One-page checkout");

          yield* returnMuchLater(app, mood);

          yield* router.forward;

          yield* app.expect(button("Project Bakery")).toExist();

          yield* router.back;

          yield* app.expect(name).toHaveValue("One-page checkout");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(name).toHaveValue("One-page checkout");

          yield* Ref.set(server, "well");

          yield* describeNewCheckout("Changed meanwhile");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(name).toHaveValue("One-page checkout");

          yield* app.expect(description).toHaveValue("Changed meanwhile");
        })
    );

    it.effect("do not go to another flag that got the same key", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.type(name, "One-page checkout");

        yield* replaceNewCheckout;

        yield* app.expect(heading("Night checkout")).toExist();

        yield* app.expect(dialog).toBeAbsent();
      })
    );

    it.effect("change in every environment, with tags of other flags", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.type(name, "One-page checkout");

        yield* app.type(tags, "shop, pay");

        yield* app.click(button("payment"));

        yield* app.expect(tags).toHaveValue("shop, payment");

        yield* app.expect(tags).toBeFocused();

        yield* openPeople(app, "Maintainer");

        yield* app.click(personIn("Maintainer", "Nobody"));

        yield* app.expect(maintainer).toHaveText("Nobody");

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();

        yield* app.expect(heading("One-page checkout")).toExist();

        yield* app.expect(Locator.text("shop, payment")).toExist();
      })
    );

    it.effect("keep what the person types while the server saves", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(name, "One-page checkout");

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.type(description, "Typed too late");

        yield* TestClock.adjust("11 seconds");

        yield* Ref.set(mood, "well");

        yield* app
          .expect(news)
          .toHaveText(
            "Saved, except for what you have changed since then. Save again to keep it."
          );

        yield* app.expect(description).toHaveValue("Typed too late");

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();

        yield* app.expect(Locator.text("Typed too late")).toExist();
      })
    );

    it.effect("are saved although the answer gets lost", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(tags, "shop,pay");

        yield* Ref.set(mood, "mute");

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();

        yield* app.expect(Locator.text("shop, pay")).toExist();
      })
    );

    it.effect("say which variant is still in use", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.click(role("radio", { name: "Own variants" }));

        yield* app.type(label("Name of variant 2"), "old");

        yield* app.click(save);

        yield* app
          .expect(error)
          .toHaveText(
            "The variant off is still in use in Production. Take it out there first."
          );
      })
    );
  }
);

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
      const app = yield* openDetails;

      yield* app.expect(maintainer).toHaveText("Tom Keller");

      yield* openPeople(app, "Maintainer");

      yield* app
        .expect(role("listbox", { name: "Maintainer" }))
        .toHaveText("NobodyTom KellerJonas ÖztürkLena HofmannMira Baumann");

      yield* app.type(personSearch, "o");

      yield* app
        .expect(role("listbox", { name: "Maintainer" }))
        .toHaveText("Jonas Öztürk");

      yield* app.keydown(personSearch, "Enter");

      yield* openPeople(app, "Maintainer");

      yield* app.type(personSearch, "");

      yield* app.expect(personIn("Maintainer", "Tom Keller")).toExist();

      yield* app.keydown(personSearch, "Escape");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.click(open);

      yield* openPeople(app, "Maintainer");

      yield* app.expect(personIn("Maintainer", "Jonas Öztürk")).toExist();

      yield* app.expect(personIn("Maintainer", "Tom Keller")).toBeAbsent();
    })
  );

  it.effect("has a name also before the others load", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;
      const server = yield* ServerMood;

      yield* Ref.set(server, "gone");

      yield* openPeople(app, "Maintainer");

      yield* app.expect(personIn("Maintainer", "Tom Keller")).toExist();

      yield* app.expect(personIn("Maintainer", "Jonas Öztürk")).toBeAbsent();

      yield* app
        .expect(Locator.text("Louver does not answer. Check your connection."))
        .toExist();

      yield* app
        .expect(role("dialog", { name: "Maintainer" }))
        .toHaveAttribute("data-arriving", false);

      yield* Ref.set(server, "well");

      yield* TestClock.adjust("2 seconds");

      yield* app.expect(personIn("Maintainer", "Jonas Öztürk")).toExist();
    })
  );

  it.effect("has a name after a save, also before the flag loads again", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;
      const server = yield* ServerMood;

      yield* pickPerson(app, "Maintainer", "Lena");

      yield* Ref.set(server, "flagless");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.click(open);

      yield* app.expect(maintainer).toHaveText("Lena Hofmann");

      yield* openPeople(app, "Maintainer");

      yield* app.expect(personIn("Maintainer", "Unknown person")).toBeAbsent();
    })
  );

  it.effect("gets the name in the open list as soon as it is known", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;
      const server = yield* ServerMood;

      yield* pickPerson(app, "Maintainer", "Lena");

      yield* Ref.set(server, "flagless");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* Ref.set(server, "late");

      yield* app.click(open);

      yield* openPeople(app, "Maintainer");

      yield* app.expect(personIn("Maintainer", "Loading")).toExist();

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(personIn("Maintainer", "Lena Hofmann")).toExist();
    })
  );

  it.effect("says at the field why the server refuses a person", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;
      const refused = "This person cannot see the project. Choose another one.";

      yield* pickPerson(app, "Maintainer", "Mira");

      yield* app.click(save);

      yield* app.expect(Locator.text(refused)).toExist();

      yield* app.expect(maintainer).toHaveAttribute("aria-invalid", "true");

      yield* pickPerson(app, "Maintainer", "Jonas");

      yield* app.expect(Locator.text(refused)).toBeAbsent();

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();
    })
  );
});

layer(browserAt(flagPage, { ...start, rivalDetails }), { buildPerTest: true })(
  "the details that somebody else saves first",
  (it) => {
    it.effect("stay, unless the person changed the same and saves again", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.type(name, "One-page checkout");

        yield* app.click(save);

        yield* app.expect(description).toHaveValue("Pay on one page.");

        yield* app.expect(error).toBeAbsent();

        yield* app.expect(name).toHaveValue("One-page checkout");

        yield* app
          .expect(news)
          .toHaveText(
            "While you were writing, somebody else changed this as well. If you save, your version applies:Name, now Fast checkout"
          );

        yield* app.click(save);

        yield* app.expect(heading("One-page checkout")).toExist();
      })
    );
  }
);

layer(browserAt(flagPage, { ...start, isForAdmins: true, user: jonas }))(
  "the details of a flag in an environment for admins",
  (it) => {
    it.effect("name the environment that an editor cannot change", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.click(label("Also for browsers", { exact: false }));

        yield* app.click(save);

        yield* app
          .expect(error)
          .toHaveText(
            "Only admins can change flags in Production. You can still change the name, the description, the tags and the maintainer."
          );
      })
    );
  }
);
