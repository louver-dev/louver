import { assert, layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserStorage } from "../../flag-config/browser-storage.ts";
import { changeElsewhere, leaveFor } from "../../setup/away.ts";
import { browserAt, comeBack, openApp, openTab } from "../../setup/browser.ts";
import { jonas, kiosk, lena } from "../../setup/kiosk.ts";
import { ServerCalls, ServerMood } from "../../setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "../../setup/new-checkout.ts";
import { chooseAction } from "../../setup/pages/environment-menu.ts";
import { currentDraft, flagSwitch } from "../../setup/pages/flag-editor.ts";
import { asSomebodyElse } from "../../setup/segment-config.ts";

const { label, role } = HtmlLocator;

const question = role("alertdialog", {
  name: "Sign out with unsaved changes?",
});

const signOut = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(role("button", { name: lena.name }));

  yield* app.click(role("menuitem", { name: "Sign out" }));
});

const list = "/projects/kiosk/flags";
const missing = role("heading", { name: "This environment does not exist" });

const openInNoEnvironment = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(role("switch", { name: "The flag is on" }));

  yield* leaveFor(`${list}?env=nowhere`);

  yield* app.expect(missing).toExist();

  return app;
});

const canary = {
  key: EntityKeySchema.make("canary"),
  name: NameSchema.make("Canary"),
  projectId: kiosk.id,
};

const openWithoutEnvironment = Effect.fnUntraced(function* (address: string) {
  const { id: environmentId } = yield* asSomebodyElse((louver) =>
    louver["environments.create"](canary)
  );

  const app = yield* openApp;

  yield* leaveFor(`${flagPage}?env=canary`);

  yield* app.click(role("switch", { name: "The flag is on" }));

  yield* leaveFor(address);

  yield* changeElsewhere((louver) =>
    louver["environments.delete"]({ environmentId, projectId: kiosk.id })
  );

  return app;
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the drafts while the list of flags is open",
  (it) => {
    it.effect("are gone as long as the project lacks their environment", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutEnvironment(list);

        yield* signOut(app);

        yield* app.expect(question).toBeAbsent();
      })
    );

    it.effect("are gone when the address names the deleted environment", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutEnvironment(`${list}?env=canary`);

        yield* app.expect(missing).toExist();

        yield* signOut(app);

        yield* app.expect(question).toBeAbsent();
      })
    );

    it.effect("are gone with their flag, also in no environment", () =>
      Effect.gen(function* () {
        const app = yield* openInNoEnvironment;

        yield* deleteNewCheckout;

        yield* TestClock.adjust("1 minute");

        yield* signOut(app);

        yield* app.expect(question).toBeAbsent();
      })
    );

    it.effect("ask the server only while they have changes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const calls = yield* ServerCalls;

        const countCalls = Effect.map(
          Ref.get(calls),
          Arr.countBy((call) => call === "flags.existing")
        );

        const before = yield* countCalls;

        yield* app.click(flagSwitch);

        yield* TestHost.settle;

        const after = yield* countCalls;

        assert.deepStrictEqual([before, after], [0, 1]);
      })
    );

    it.effect("stay with a flag that exists, also in no environment", () =>
      Effect.gen(function* () {
        const app = yield* openInNoEnvironment;

        yield* signOut(app);

        yield* app.expect(question).toExist();
      })
    );

    it.effect("are back as soon as the list has their environment", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutEnvironment(list);

        yield* changeElsewhere((louver) =>
          louver["environments.create"](canary)
        );

        yield* signOut(app);

        yield* app.expect(question).toExist();
      })
    );
  }
);

layer(Layer.mergeAll(browserAt(flagPage, withNewCheckout), browserStorage()), {
  buildPerTest: true,
})("the drafts in an environment that only one of two tabs knows", (it) => {
  it.effect("are kept by both", () =>
    Effect.gen(function* () {
      yield* openApp;

      yield* TestHost.settle;

      yield* asSomebodyElse((louver) => louver["environments.create"](canary));

      const app = yield* openTab(`${flagPage}?env=canary`);

      yield* app.click(flagSwitch);

      yield* TestHost.settle;

      yield* signOut(app);

      yield* app.expect(question).toExist();
    })
  );

  it.effect("are kept when the other tab opens the settings", () =>
    Effect.gen(function* () {
      yield* openApp;

      yield* TestHost.settle;

      yield* asSomebodyElse((louver) => louver["environments.create"](canary));

      const app = yield* openTab(`${flagPage}?env=canary`);

      yield* app.click(flagSwitch);

      yield* TestHost.settle;

      yield* leaveFor("/projects/kiosk/settings");

      yield* signOut(app);

      yield* app.expect(question).toExist();
    })
  );
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the drafts of a flag that somebody deletes while the server has an error",
  (it) => {
    it.effect("are gone soon after it works again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(flagSwitch);

        yield* Ref.set(mood, "flagless");

        yield* deleteNewCheckout;

        yield* TestHost.settle;

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app
          .expect(role("heading", { name: "This flag does not exist" }))
          .toExist();

        yield* signOut(app);

        yield* app.expect(question).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the drafts of a project that the person deletes",
  (it) => {
    it.effect("are gone with it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const deletion = role("button", { name: "Delete project" });
        const dialog = role("dialog");

        yield* app.click(role("switch", { name: "The flag is on" }));

        yield* leaveFor("/projects/kiosk/settings?view=project");

        yield* app.click(deletion);

        yield* app.type(label("Enter kiosk to delete it"), "kiosk");

        yield* app.click(Locator.inside(dialog, deletion));

        yield* app.expect(dialog).toBeAbsent();

        yield* signOut(app);

        yield* app.expect(question).toBeAbsent();
      })
    );
  }
);

const staging = `${flagPage}?env=staging`;

const asAdmin = {
  ...withNewCheckout,
  members: [{ projectId: kiosk.id, role: "admin" as const, userId: jonas.id }],
  user: jonas,
};

const refusals = [
  {
    ask: Effect.fnUntraced(function* (app: Effect.Success<typeof openApp>) {
      yield* chooseAction(app, "Staging", "Delete");

      yield* app.type(label("Enter staging to delete it"), "staging");
    }),
    confirm: role("button", { name: "Delete environment" }),
    request: "to delete their environment",
    view: "",
  },
  {
    ask: Effect.fnUntraced(function* (app: Effect.Success<typeof openApp>) {
      yield* app.click(role("button", { name: "Delete project" }));

      yield* app.type(label("Enter kiosk to delete it"), "kiosk");
    }),
    confirm: role("button", { name: "Delete project" }).pipe(
      Locator.inside(role("dialog"))
    ),
    request: "to delete the project",
    view: "?view=project",
  },
  {
    ask: (app: Effect.Success<typeof openApp>) =>
      app.click(role("button", { name: `Remove: ${jonas.name}` })),
    confirm: role("button", { name: "Leave project" }),
    request: "to leave the project",
    view: "?view=members",
  },
];

layer(browserAt(staging, asAdmin), { buildPerTest: true })(
  "the drafts of a project that the server hides for a moment",
  (it) => {
    it.effect.each(refusals)(
      "are still there after the request $request",
      ({ ask, confirm, view }) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(flagSwitch);

          yield* leaveFor(`/projects/kiosk/settings${view}`);

          yield* ask(app);

          yield* Ref.set(mood, "closed");

          yield* app.click(confirm);

          yield* Ref.set(mood, "well");

          yield* TestClock.adjust("2 minutes");

          yield* comeBack;

          yield* leaveFor(staging);

          yield* app.expect(currentDraft).toExist();
        })
    );

    it.effect("are gone after the person left the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* leaveFor("/projects/kiosk/settings?view=members");

        yield* app.click(role("button", { name: `Remove: ${jonas.name}` }));

        yield* app.click(role("button", { name: "Leave project" }));

        yield* app.click(role("button", { name: jonas.name }));

        yield* app.click(role("menuitem", { name: "Sign out" }));

        yield* app.expect(question).toBeAbsent();
      })
    );
  }
);
