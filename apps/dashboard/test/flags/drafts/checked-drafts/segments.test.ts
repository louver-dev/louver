import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserStorage } from "#test/flag-config/browser-storage.ts";
import { leaveFor } from "#test/setup/away.ts";
import { addKeys, browserAt, openApp, openTab } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { createCanary, withNewCheckout } from "#test/setup/new-checkout.ts";
import { lossOfDrafts, signOut } from "#test/setup/pages/signing-out.ts";
import { deleteBeta, renameBeta } from "#test/setup/segment-config.ts";

const page = "/projects/kiosk/segments/beta";

layer(Layer.mergeAll(browserAt(page, withNewCheckout), browserStorage()), {
  buildPerTest: true,
})(
  "the drafts of a segment in an environment that another tab could not load",
  (it) => {
    it.effect("stay when the other tab hears of a change", () =>
      Effect.gen(function* () {
        const other = yield* browserAt(page, withNewCheckout).pipe(
          Layer.fresh,
          Layer.build
        );

        yield* Effect.gen(function* () {
          const mood = yield* ServerMood;

          yield* openApp;

          yield* TestHost.settle;

          yield* Ref.set(mood, "placeless");

          yield* createCanary;

          yield* TestHost.settle;
        }).pipe(Effect.provide(other));

        yield* createCanary;

        const app = yield* openTab(`${page}?env=canary`);

        yield* addKeys(app, "cem");

        yield* TestHost.settle;

        yield* renameBeta("Night owls").pipe(
          Effect.andThen(TestHost.settle),
          Effect.provide(other)
        );

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toExist();
      })
    );
  }
);

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "the drafts of a segment that somebody deletes",
  (it) => {
    it.effect.each([
      { open: "the list of flags", where: "flags" },
      { open: "the settings", where: "settings" },
      { open: "its own page", where: "segments/beta" },
    ])("are gone while the person has $open open", ({ where }) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addKeys(app, "cem");

        yield* leaveFor(`/projects/kiosk/${where}`);

        yield* deleteBeta;

        yield* TestHost.settle;

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toBeAbsent();
      })
    );
  }
);
