import { layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk, production, staging } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const createCanary = asSomebodyElse((louver) =>
  louver["environments.create"]({
    key: EntityKeySchema.make("canary"),
    name: NameSchema.make("Canary"),
    projectId: kiosk.id,
  })
);

layer(browserAt("/projects/kiosk/flags?env=staging", withNewCheckout))(
  "the open list of flags while somebody changes the environments",
  (it) => {
    it.effect("can show the new one, and not a deleted one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(role("link", { name: "Staging" })).toExist();

        yield* createCanary;

        yield* app.expect(role("link", { name: "Canary" })).toExist();

        yield* asSomebodyElse((louver) =>
          louver["environments.delete"]({
            environmentId: staging.id,
            projectId: kiosk.id,
          })
        );

        yield* app
          .expect(role("heading", { name: "This environment does not exist" }))
          .toExist();
      })
    );
  }
);

layer(browserAt("/projects/kiosk/flags?env=canary", withNewCheckout))(
  "the list of flags in an environment that does not exist yet",
  (it) => {
    it.effect("opens as soon as somebody creates it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("heading", { name: "This environment does not exist" }))
          .toExist();

        yield* createCanary;

        yield* app.expect(role("link", { name: "New checkout" })).toExist();
      })
    );
  }
);

layer(
  browserAt("/projects/kiosk/flags?env=staging", {
    ...withNewCheckout,
    flags: [],
  })
)("the open list of a project without flags", (it) => {
  it.effect("notices a deleted environment too", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(role("heading", { name: "No flag yet" })).toExist();

      yield* asSomebodyElse((louver) =>
        louver["environments.delete"]({
          environmentId: staging.id,
          projectId: kiosk.id,
        })
      );

      yield* app
        .expect(role("heading", { name: "This environment does not exist" }))
        .toExist();
    })
  );
});

const flagsInTwoPlaces = {
  ...withNewCheckout,
  flags: [
    flagOf(1, {
      environments: Arr.map([production, staging], ({ id }) =>
        serves({ environmentId: id })
      ),
      name: NameSchema.make("New checkout"),
    }),
  ],
};

layer(browserAt("/projects/kiosk/flags", flagsInTwoPlaces))(
  "the open list of flags whose environment somebody deletes",
  (it) => {
    it.effect("never shows its rows under the name of another one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.expect(role("link", { name: "New checkout" })).toExist();

        yield* Ref.set(mood, "placeless");

        yield* asSomebodyElse((louver) =>
          louver["environments.delete"]({
            environmentId: production.id,
            projectId: kiosk.id,
          })
        );

        yield* TestHost.settle;

        yield* app.expect(role("link", { name: "New checkout" })).toBeAbsent();

        yield* Ref.set(mood, "flagless");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(role("link", { name: "New checkout" })).toBeAbsent();

        yield* app.expect(role("button", { name: "Try again" })).toExist();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app
          .expect(role("table", { name: /in Staging/u }))
          .toHaveText(/On for everyone/u);
      })
    );
  }
);
