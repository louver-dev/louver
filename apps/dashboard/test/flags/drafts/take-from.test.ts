import { layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { kiosk } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { asSomebodyElse } from "../../setup/segment-config.ts";

const { label, role } = HtmlLocator;

const discard = role("button", { name: "Discard" });

const from = (name: string) =>
  role("button", { name }).pipe(
    Locator.inside(role("group", { name: "Take over from" }))
  );

const fromStaging = from("Staging");

const signedIn = browserAt(flagPage, withNewCheckout);

layer(signedIn, { buildPerTest: true })(
  "taking over from another environment",
  (it) => {
    it.effect("works again after the server did not answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const problem = Locator.text(
          "This configuration does not load. Try again."
        );

        yield* Ref.set(mood, "gone");

        yield* app.click(fromStaging);

        yield* app.expect(problem).toExist();

        yield* Ref.set(mood, "well");

        yield* app.click(fromStaging);

        yield* app.expect(discard).toExist();

        yield* app.expect(problem).toBeAbsent();
      })
    );

    it.effect(
      "says so when the other environment has the same, until the draft is discarded",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          const same = Locator.text(
            "Staging already has the same configuration."
          );

          yield* app.click(fromStaging);

          yield* app.expect(discard).toExist();

          yield* app.expect(same).toBeAbsent();

          yield* app.click(fromStaging);

          yield* app.expect(same).toExist();

          yield* app.click(discard);

          yield* app.expect(same).toBeAbsent();

          yield* app.expect(discard).toBeAbsent();

          yield* app.click(fromStaging);

          yield* app.expect(discard).toExist();
        })
    );

    it.effect("forgets an old problem after Back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const problem = Locator.text(
          "This configuration does not load. Try again."
        );

        yield* Ref.set(mood, "gone");

        yield* app.click(fromStaging);

        yield* app.expect(problem).toExist();

        yield* Ref.set(mood, "well");

        yield* visitProfile(app);

        yield* app.expect(fromStaging).toExist();

        yield* app.expect(problem).toBeAbsent();
      })
    );

    it.effect("does not wait for an environment that was picked before", () =>
      Effect.gen(function* () {
        yield* asSomebodyElse((louver) =>
          louver["environments.create"]({
            key: EntityKeySchema.make("canary"),
            name: NameSchema.make("Canary"),
            projectId: kiosk.id,
          })
        );

        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.click(fromStaging);

        yield* Ref.set(mood, "well");

        yield* app.click(from("Canary"));

        yield* app.expect(discard).toExist();
      })
    );

    it.effect("keeps what the person changes while it loads", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const flagSwitch = role("switch", { name: "The flag is on" });
        const mood = yield* ServerMood;

        const anyway = role("button", {
          name: "Replace them with the version from Staging",
        });

        yield* Ref.set(mood, "late");

        yield* app.click(fromStaging);

        yield* app.click(role("button", { name: "Add rule" }));

        yield* app.type(label("Attribute"), "country");

        yield* app.expect(anyway).toBeAbsent();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(anyway).toExist();

        yield* app.expect(label("Attribute")).toHaveValue("country");

        yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "true");

        yield* app.click(anyway);

        yield* app.expect(anyway).toBeAbsent();

        yield* app.expect(label("Attribute")).toBeAbsent();

        yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "false");

        yield* app
          .expect(role("group", { name: "Take over from" }))
          .toBeFocused();
      })
    );

    it.effect("replaces a draft that was there before", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const flagSwitch = role("switch", { name: "The flag is on" });

        yield* app.click(role("button", { name: "Add rule" }));

        yield* app.click(fromStaging);

        yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "false");

        yield* app.expect(label("Attribute")).toBeAbsent();
      })
    );

    it.effect("forgets the other version together with the draft", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const notice = Locator.text(
          "You changed something in the meantime. Your changes are still here."
        );

        yield* Ref.set(mood, "late");

        yield* app.click(fromStaging);

        yield* app.click(role("button", { name: "Add rule" }));

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(notice).toExist();

        yield* app.click(discard);

        yield* app.expect(notice).toBeAbsent();

        yield* app.click(role("button", { name: "Add rule" }));

        yield* app.expect(notice).toBeAbsent();
      })
    );

    it.effect("takes over what loads after the person discards the draft", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(role("switch", { name: "The flag is on" }));

        yield* Ref.set(mood, "late");

        yield* app.click(fromStaging);

        yield* app.click(discard);

        yield* app.expect(discard).toBeAbsent();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(discard).toExist();
      })
    );
  }
);
