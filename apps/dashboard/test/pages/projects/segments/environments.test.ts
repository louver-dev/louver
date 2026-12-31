import { layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { returnMuchLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk, staging } from "#test/setup/kiosk.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const link = (name: string) => role("link", { name });

const tab = (name: string) =>
  role("link", { name: new RegExp(`^${name}`, "u") });

const question = role("alertdialog");
const page = "/projects/kiosk/segments/beta";

const createCanary = asSomebodyElse((louver) =>
  louver["environments.create"]({
    key: EntityKeySchema.make("canary"),
    name: NameSchema.make("Canary"),
    projectId: kiosk.id,
  })
);

const deleteEnvironment = (environmentId: typeof staging.id) =>
  asSomebodyElse((louver) =>
    louver["environments.delete"]({ environmentId, projectId: kiosk.id })
  );

layer(browserAt(page, withNewCheckout))(
  "a segment on an open page while somebody changes the environments",
  (it) => {
    it.effect("can be seen in the new one, and not in a deleted one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(tab("Staging")).toExist();

        yield* createCanary;

        yield* app.expect(tab("Canary")).toExist();

        yield* deleteEnvironment(staging.id);

        yield* app.expect(tab("Staging")).toBeAbsent();
      })
    );
  }
);

layer(browserAt(page, withNewCheckout))(
  "a segment on an open page whose new environments do not load",
  (it) => {
    it.effect("can be seen there soon after they load again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "placeless");

        yield* createCanary;

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(tab("Staging")).toExist();

        yield* app.expect(tab("Canary")).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(tab("Canary")).toExist();
      })
    );
  }
);

const stagingUses = Ref.makeUnsafe<Uses>([
  { environmentId: staging.id, flagId: flagOf(1).id },
]);

layer(browserAt(page, { ...withNewCheckout, usesNow: stagingUses }))(
  "the open question of a segment whose only use goes away with its environment",
  (it) => {
    it.effect("does not name the flag while a newer answer is on its way", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const flag = link("New checkout").pipe(Locator.inside(question));

        yield* app.click(role("button", { name: "Delete" }));

        yield* app.expect(flag).toExist();

        yield* Ref.set(stagingUses, []);

        yield* Ref.set(mood, "late");

        yield* Effect.addFinalizer(() => TestClock.adjust("11 seconds"));

        yield* deleteEnvironment(staging.id).pipe(Effect.forkScoped);

        yield* TestClock.adjust("15 seconds");

        yield* app.expect(flag).toBeAbsent();
      })
    );
  }
);

const usesNow = Ref.makeUnsafe<Uses>([]);

const usedLater = Ref.makeUnsafe<Uses>([]);

layer(
  browserAt(page, {
    ...withNewCheckout,
    projects: [kiosk, bakery],
    usesNow: usedLater,
  })
)(
  "a segment in a new environment on a page without a live connection",
  (it) => {
    it.effect(
      "is in use there as the question says, until the environment is gone",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* returnMuchLater(app, "deaf");

          const { id } = yield* createCanary;

          yield* Ref.set(usedLater, [
            { environmentId: id, flagId: flagOf(1).id },
          ]);

          yield* app.click(role("button", { name: "Delete" }));

          yield* app.expect(question).toHaveText(/Canary.*New checkout/u);

          yield* Ref.set(mood, "well");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(Locator.text(/connecting again/iu)).toBeAbsent();

          yield* deleteEnvironment(id);

          yield* app.expect(tab("Canary")).toBeAbsent();
        })
    );
  }
);

layer(browserAt(page, { ...withNewCheckout, usesNow }))(
  "the open question of a segment that a flag starts to use in a new environment",
  (it) => {
    it.effect("names the environment", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("button", { name: "Delete" }));

        const { id } = yield* createCanary;

        yield* Ref.set(usesNow, [{ environmentId: id, flagId: flagOf(1).id }]);

        yield* createNightCheckout;

        yield* app.expect(question).toHaveText(/Canary.*New checkout/u);

        yield* app
          .expect(link("New checkout").pipe(Locator.inside(question)))
          .toHaveAttribute("href", "/projects/kiosk/flags/flag-1?env=canary");
      })
    );
  }
);
