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

import { leaveWhileSaving, returnMuchLater } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { bakery, jonas, kiosk, mira, tom } from "../../setup/kiosk.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  flagPage,
  replaceNewCheckout,
  withNewCheckout,
} from "../../setup/new-checkout.ts";
import { detailsForm } from "../../setup/pages/details-form.ts";

const { label, role } = HtmlLocator;

const { description, dialog, error, name, news, open, save } = detailsForm;

const maintainer = label("Maintainer");
const tags = label("Tags");

const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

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
        const app = yield* openApp;

        yield* app.click(open);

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
          const app = yield* openApp;
          const router = yield* Router.Router;
          const server = yield* ServerMood;

          yield* app.click(open);

          yield* app.type(name, "One-page checkout");

          yield* returnMuchLater(app, mood);

          yield* router.forward;

          yield* app
            .expect(role("button", { name: "Project Bakery" }))
            .toExist();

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

    it.effect("that got lost after the form closed are not kept", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, "One-page checkout");

        yield* closeEarly(app, save, { isLost: true });

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue("New checkout");

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);
      })
    );

    it.effect("that got lost say so in the form if it is open again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, "One-page checkout");

        yield* closeEarly(app, save, { isLost: true });

        yield* app.click(open);

        yield* lateAnswer;

        yield* app.expect(error).toExist();

        yield* app.expect(name).toHaveValue("One-page checkout");

        yield* app.expect(unsaved).toBeAbsent();
      })
    );

    it.effect("do not go to another flag that got the same key", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, "One-page checkout");

        yield* replaceNewCheckout;

        yield* app
          .expect(role("heading", { name: "Night checkout" }))
          .toExist();

        yield* app.expect(dialog).toBeAbsent();
      })
    );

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

        yield* app.expect(dialog).toBeAbsent();

        yield* app
          .expect(role("heading", { name: "One-page checkout" }))
          .toExist();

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
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(open);

        yield* app.type(tags, "shop,pay");

        yield* Ref.set(mood, "mute");

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();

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

        yield* app
          .expect(error)
          .toHaveText(
            "The variant off is still in use in Production. Take it out there first."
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

      yield* app.expect(choice("Jonas Öztürk")).toExist();

      yield* app.change(maintainer, jonas.id);

      yield* app.expect(choice("Tom Keller")).toExist();

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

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

      yield* app.expect(choice("Mira Baumann")).toExist();

      yield* app.change(maintainer, mira.id);

      yield* app.click(save);

      yield* app.expect(Locator.text(refused)).toExist();

      yield* app.expect(maintainer).toHaveAttribute("aria-invalid", "true");

      yield* app.change(maintainer, jonas.id);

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
        const app = yield* openApp;

        yield* app.click(open);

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

        yield* app
          .expect(role("heading", { name: "One-page checkout" }))
          .toExist();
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

        yield* app
          .expect(error)
          .toHaveText(
            "Only admins can change flags in Production. You can still change the name, the description, the tags and the maintainer."
          );
      })
    );
  }
);
