import { assert, describe, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserStorage } from "#test/flag-config/browser-storage.ts";
import { callGone, storedDrafts } from "#test/flag-config/stored-drafts.ts";
import { addKeys, browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import {
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";
import { deleteBeta } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });

const question = role("alertdialog", {
  name: "Sign out with unsaved changes?",
});

const signOut = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button(lena.name));

  yield* app.click(role("menuitem", { name: "Sign out" }));
});

const places = [
  {
    change: (app: Effect.Success<typeof openApp>) => app.click(flagSwitch),
    page: flagPage,
    remove: deleteNewCheckout,
    what: "flag",
  },
  {
    change: (app: Effect.Success<typeof openApp>) => addKeys(app, "cem"),
    page: "/projects/kiosk/segments/beta",
    remove: deleteBeta,
    what: "segment",
  },
];

describe.each(places)(
  "the draft of a $what that a tab of an earlier version calls gone",
  ({ change, page, remove }) => {
    layer(Layer.mergeAll(browserAt(page, withNewCheckout), browserStorage()), {
      buildPerTest: true,
    })((it) => {
      it.effect("has the field that such a tab needs to keep it", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* change(app);

          yield* TestHost.settle;

          const drafts = yield* storedDrafts;

          assert.deepStrictEqual(
            Arr.map(drafts, ({ record }) => record["isMissing"]),
            [false]
          );
        })
      );

      it.effect("still counts at the sign-out", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* change(app);

          yield* TestHost.settle;

          yield* callGone;

          yield* TestHost.settle;

          yield* signOut(app);

          yield* app.expect(question).toExist();
        })
      );

      it.effect("is there two days later", () =>
        Effect.gen(function* () {
          yield* openApp.pipe(
            Effect.tap(change),
            Effect.andThen(TestHost.settle),
            Effect.scoped
          );

          yield* callGone;

          yield* TestClock.adjust("2 days");

          const app = yield* openApp;

          yield* app.expect(button("Review change")).toExist();
        })
      );

      it.effect("does not count when the server says so too", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* change(app);

          yield* callGone;

          yield* remove;

          yield* TestHost.settle;

          yield* signOut(app);

          yield* app.expect(question).toBeAbsent();
        })
      );
    });
  }
);
