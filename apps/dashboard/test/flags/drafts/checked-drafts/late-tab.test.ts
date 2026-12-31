import { assert, describe, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserStorage } from "#test/flag-config/browser-storage.ts";
import { addKeys, browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";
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

const countChecks = ServerCalls.pipe(
  Effect.flatMap((calls) => Ref.get(calls)),
  Effect.map((calls) =>
    Arr.countBy(calls, (call) => Str.endsWith(".existing")(call))
  )
);

const places = [
  {
    change: (app: Effect.Success<typeof openApp>) => app.click(flagSwitch),
    changeMore: (app: Effect.Success<typeof openApp>) =>
      app
        .click(button("Person is ann"))
        .pipe(Effect.andThen(app.click(button("Remove ann")))),
    page: flagPage,
    remove: deleteNewCheckout,
    what: "flag",
  },
  {
    change: (app: Effect.Success<typeof openApp>) => addKeys(app, "cem"),
    changeMore: (app: Effect.Success<typeof openApp>) => addKeys(app, "dora"),
    page: "/projects/kiosk/segments/beta",
    remove: deleteBeta,
    what: "segment",
  },
];

describe.each(places)(
  "the draft of a $what that a tab without news changes",
  ({ change, changeMore, page, remove }) => {
    const lateTab = browserAt(page, withNewCheckout).pipe(
      Layer.fresh,
      Layer.build
    );

    layer(Layer.mergeAll(browserAt(page, withNewCheckout), browserStorage()), {
      buildPerTest: true,
    })((it) => {
      it.effect("is checked once more in a tab that called it gone", () =>
        Effect.gen(function* () {
          const other = yield* lateTab;
          const app = yield* openApp;
          const late = yield* openApp.pipe(Effect.provide(other));

          yield* change(app);

          yield* TestHost.settle;

          yield* remove;

          yield* TestHost.settle;

          const before = yield* countChecks;

          yield* changeMore(late).pipe(
            Effect.andThen(TestHost.settle),
            Effect.provide(other)
          );

          yield* TestHost.settle;

          const after = yield* countChecks;

          assert.strictEqual(after - before, 1);

          yield* signOut(app);

          yield* app.expect(question).toBeAbsent();
        })
      );

      it.effect("costs no request while the server has it", () =>
        Effect.gen(function* () {
          const other = yield* lateTab;
          const app = yield* openApp;
          const late = yield* openApp.pipe(Effect.provide(other));

          yield* change(app);

          yield* TestHost.settle;

          const before = yield* countChecks;

          yield* changeMore(late).pipe(
            Effect.andThen(TestHost.settle),
            Effect.provide(other)
          );

          yield* TestHost.settle;

          const after = yield* countChecks;

          assert.strictEqual(after, before);

          yield* signOut(app);

          yield* app.expect(question).toExist();
        })
      );
    });
  }
);
