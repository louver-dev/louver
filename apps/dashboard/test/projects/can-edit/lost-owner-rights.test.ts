import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, lena } from "#test/setup/kiosk.ts";
import { beta } from "#test/setup/louver/segments/known.ts";
import { secretEnd } from "#test/setup/louver/settings.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";
import { nameNewKey } from "#test/setup/pages/sdk-keys.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const settings = "/projects/kiosk/settings?view=sdk-keys";

const owners = {
  ...withNewCheckout,
  members: [],
  people: [Struct.assign(jonas, { owner: true }), lena],
};

const ownerAndAdmin = {
  ...owners,
  members: [{ projectId: kiosk.id, role: "admin" as const, userId: lena.id }],
};

const loseOwnerRights = asSomebodyElse((louver) =>
  louver["users.setOwner"]({ owner: false, userId: lena.id })
).pipe(Effect.andThen(TestClock.adjust("2 minutes")), Effect.andThen(comeBack));

layer(browserAt(settings, ownerAndAdmin))(
  "an admin who was an owner too",
  (it) => {
    it.effect("still sees the SDK key that they just created", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const secret = HtmlLocator.label("SDK key");

        yield* nameNewKey(app, "Checkout");

        yield* app.click(button("Create key"));

        yield* app.expect(secret).toHaveValue(`louver_server_${secretEnd}`);

        yield* loseOwnerRights;

        yield* app.expect(secret).toHaveValue(`louver_server_${secretEnd}`);
      })
    );
  }
);

for (const { address, kind } of [
  { address: flagPage, kind: "flag" },
  { address: `/projects/kiosk/segments/${beta.key}`, kind: "segment" },
]) {
  layer(browserAt(address, ownerAndAdmin))(
    `an admin who was an owner too, and edits a ${kind}`,
    (it) => {
      it.effect("keeps the name that they typed", () =>
        Effect.gen(function* () {
          const app = yield* openDetails;

          yield* app.type(detailsForm.name, "Typed by Lena");

          yield* loseOwnerRights;

          yield* app.expect(detailsForm.name).toHaveValue("Typed by Lena");
        })
      );
    }
  );
}

layer(browserAt(settings, owners))("an owner without a role", (it) => {
  it.effect("does not see the project any more without the rights", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(heading("SDK keys")).toExist();

      yield* loseOwnerRights;

      yield* app.expect(heading("SDK keys")).toBeAbsent();
    })
  );
});
