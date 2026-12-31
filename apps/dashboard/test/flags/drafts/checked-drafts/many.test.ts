import { layer } from "@effect/vitest";
import { mostPlaces } from "@louver/contracts/flag/list/existing";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserStorage } from "#test/flag-config/browser-storage.ts";
import { copyDraft } from "#test/flag-config/stored-drafts.ts";
import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";

const { role } = HtmlLocator;

const question = role("alertdialog", {
  name: "Sign out with unsaved changes?",
});

const openWithMany = Effect.fnUntraced(function* (feeling: Mood) {
  const mood = yield* ServerMood;

  yield* openApp.pipe(
    Effect.flatMap((app) => app.click(flagSwitch)),
    Effect.andThen(TestHost.settle),
    Effect.scoped
  );

  yield* copyDraft(mostPlaces);

  yield* leaveFor("/projects/kiosk/flags");

  yield* Ref.set(mood, feeling);

  return yield* Effect.tap(openApp, TestHost.settle);
});

const signOut = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(role("button", { name: lena.name }));

  yield* app.click(role("menuitem", { name: "Sign out" }));
});

layer(Layer.mergeAll(browserAt(flagPage, withNewCheckout), browserStorage()), {
  buildPerTest: true,
})("the drafts of more gone flags than one question can have", (it) => {
  it.effect("do not count at the sign-out", () =>
    Effect.gen(function* () {
      const app = yield* openWithMany("well");

      yield* deleteNewCheckout;

      yield* TestHost.settle;

      yield* signOut(app);

      yield* app.expect(question).toBeAbsent();
    })
  );

  it.effect("do not hide the last one, whose flag exists", () =>
    Effect.gen(function* () {
      const app = yield* openWithMany("well");

      yield* signOut(app);

      yield* app.expect(question).toExist();
    })
  );

  it.effect("still count while the server cannot say it", () =>
    Effect.gen(function* () {
      const app = yield* openWithMany("flagless");

      yield* signOut(app);

      yield* app.expect(question).toExist();
    })
  );
});
