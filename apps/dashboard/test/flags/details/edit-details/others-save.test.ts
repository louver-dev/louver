import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt } from "#test/setup/browser.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  flagPage,
  renameNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";

const { description, dialog, name, news, open, save, unsaved } = detailsForm;

const browsers = HtmlLocator.label("Also for browsers", { exact: false });

const tags = HtmlLocator.label("Tags");

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the details of a flag that others save during the save",
  (it) => {
    it.effect("are done when the page only sees what came after them", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(name, "One-page checkout");

        yield* TestHost.setVisible(false);

        yield* Ref.set(mood, "behind");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* renameNewCheckout(
          { description: "Changed meanwhile", name: "Fast checkout" },
          2
        );

        yield* TestHost.setVisible(true);

        yield* app.expect(heading("Fast checkout")).toExist();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(dialog).toBeAbsent();
      })
    );

    it.effect("keep what the person changed back before a late answer", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(name, "One-page checkout");

        yield* TestHost.setVisible(false);

        yield* Ref.set(mood, "behind");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* renameNewCheckout(
          { description: "Changed meanwhile", name: "Fast checkout" },
          2
        );

        yield* TestHost.setVisible(true);

        yield* app.expect(description).toHaveValue("Changed meanwhile");

        yield* app.type(description, "The new way to pay.");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(description).toHaveValue("The new way to pay.");

        yield* app.expect(name).toHaveValue("Fast checkout");
      })
    );

    it.effect("say that others turned on what the person turned off", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.click(browsers);

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* describeNewCheckout("Changed meanwhile");

        yield* lateAnswer;

        yield* app.click(browsers);

        yield* renameNewCheckout(
          {
            description: "Changed meanwhile",
            clientSide: true,
            name: "New checkout",
          },
          2
        );

        yield* app.expect(news).toHaveText(/Where the flag can be read/u);

        yield* app.expect(browsers).toBeChecked(false);
      })
    );

    it.effect("are not called a change by others when they are saved", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(name, "One-page checkout");

        yield* TestHost.setVisible(false);

        yield* Ref.set(mood, "behind");

        yield* app.click(save);

        yield* app.type(name, "New checkout");

        yield* TestClock.adjust("11 seconds");

        yield* app
          .expect(news)
          .toHaveText(
            "Saved, except for what you have changed since then. Save again to keep it."
          );
      })
    );

    it.effect("are not called unsaved after the person looked again", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(name, "One-page checkout");

        yield* Ref.set(mood, "mumbling");

        yield* app.click(save);

        yield* app.expect(heading("One-page checkout")).toExist();

        yield* app.click(open);

        yield* app.click(button("Cancel"));

        yield* lateAnswer;

        yield* app.expect(unsaved).toBeAbsent();
      })
    );

    it.effect("are not called unsaved when others go on after them", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const mood = yield* ServerMood;

        yield* app.type(name, "One-page checkout");

        yield* TestHost.setVisible(false);

        yield* Ref.set(mood, "mumbling");

        yield* app.click(save);

        yield* app.type(tags, "shop");

        yield* renameNewCheckout(
          { description: "Changed meanwhile", name: "One-page checkout" },
          2
        );

        yield* TestHost.setVisible(true);

        yield* app.expect(description).toHaveValue("Changed meanwhile");

        yield* app.click(button("Cancel"));

        yield* renameNewCheckout(
          { description: "Changed again", name: "Fast checkout" },
          3
        );

        yield* app.expect(heading("Fast checkout")).toExist();

        yield* lateAnswer;

        yield* app.expect(unsaved).toBeAbsent();
      })
    );

    it.effect("close after others change what the person left alone", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* TestHost.setVisible(false);

        yield* describeNewCheckout("Changed meanwhile");

        yield* app.click(save);

        yield* TestHost.setVisible(true);

        yield* app.expect(Locator.text("Changed meanwhile")).toExist();

        yield* app.expect(dialog).toBeAbsent();
      })
    );
  }
);
