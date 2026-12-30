import { expect, layer } from "@effect/vitest";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestGlobalEvents from "effect/ui/html/testing/TestGlobalEvents";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess } from "../../setup/away.ts";
import {
  browserAt,
  comeBack,
  goToAuditLog,
  openApp,
  savedPage,
} from "../../setup/browser.ts";
import { bakery, kiosk, staging } from "../../setup/kiosk.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const flags = Arr.append(
  Arr.makeBy(8, (index) => flagOf(index + 1)),
  flagOf(9, { name: NameSchema.make("New checkout") })
);

const { role } = HtmlLocator;
const search = role("combobox", { name: "Go to a flag" });

const result = role("option").pipe(
  Locator.inside(role("listbox", { name: "Go to a flag" }))
);

const segments = browserAt("/projects/kiosk/segments", {
  flags,
  isSignedIn: true,
});

const findCheckout = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.type(search, "check");

  yield* app
    .expect(role("option"))
    .toHaveText("Not configured: New checkoutflag-9");
});

const submitEarly = Effect.fnUntraced(function* (query: string) {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "late");

  yield* app.click(search);

  yield* app.type(search, query);

  yield* app.submit(search);

  return app;
});

const answers = Effect.andThen(lateAnswer, lateAnswer);

layer(segments, { buildPerTest: true })("the search beside a page", (it) => {
  it.effect(
    "leads to the best flag, and keeps its results until the list is gone",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(search);

        yield* app.type(search, "check");

        yield* app.keydown(search, "Enter");

        yield* app.expect(search).toHaveAttribute("aria-expanded", "false");

        yield* app
          .expect(Locator.text("Not configured: New checkoutflag-9"))
          .toExist();

        expect(router.location().url).toBe("/projects/kiosk/flags/flag-9");

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();

        yield* app.expect(Locator.attr("aria-busy", "true")).toBeAbsent();
      })
  );

  it.effect("leads to all results in the list, and is empty after that", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(search);

      yield* app.type(search, "flag");

      yield* app.click(
        role("option", { name: "Show all 9 results in the list" })
      );

      expect(router.location().url).toBe("/projects/kiosk/flags?query=flag");

      yield* app.expect(search).toBeAbsent();

      yield* router.back;

      yield* app.expect(search).toHaveValue("");

      yield* app.expect(search).toHaveAttribute("aria-expanded", "false");
    })
  );

  it.effect("waits for the first answer after an early Enter", () =>
    Effect.gen(function* () {
      const app = yield* submitEarly("check");
      const router = yield* Router.Router;

      yield* answers;

      expect(router.location().url).toBe("/projects/kiosk/flags/flag-9");

      yield* app.expect(search).toHaveValue("");
    })
  );

  it.effect("says that the first answer after an early Enter has nothing", () =>
    Effect.gen(function* () {
      const app = yield* submitEarly("nowhere");

      yield* answers;

      yield* app.fire(search, "keyup", { key: "Enter" });

      yield* app.expect(search).toHaveAttribute("aria-expanded", "true");

      yield* app.expect(role("option")).toBeAbsent();
    })
  );

  it.effect("opens no result of an earlier text", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* app.click(search);

      yield* findCheckout(app);

      yield* Ref.set(mood, "late");

      yield* app.type(search, "---");

      yield* app.keydown(search, "Enter");

      expect(router.location().url).toBe("/projects/kiosk/segments");

      yield* answers;

      yield* app.expect(role("option", { name: /flag-1/u })).toExist();

      expect(router.location().url).toBe("/projects/kiosk/segments");
    })
  );

  it.effect("does not take Shift and Enter for a pick", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(search);

      yield* findCheckout(app);

      yield* app.keydown(search, "Enter", { shift: true });

      yield* app.expectIgnored();

      yield* app.submit(search);

      expect(router.location().url).toBe("/projects/kiosk/segments");
    })
  );

  it.effect("goes nowhere after the person left the search", () =>
    Effect.gen(function* () {
      const app = yield* submitEarly("check");
      const router = yield* Router.Router;

      yield* app.focus(role("link", { name: "Audit log" }));

      yield* answers;

      expect(router.location().url).toBe("/projects/kiosk/segments");
    })
  );

  it.effect("offers no flag once the server refuses the project", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(search);

      yield* findCheckout(app);

      yield* loseAccess;

      yield* app.expect(role("option")).toBeAbsent();
    })
  );

  it.effect("offers no flag from before the server refused the project", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(search);

      yield* findCheckout(app);

      yield* loseAccess;

      yield* Ref.set(mood, "gone");

      yield* comeBack;

      yield* app.expect(role("option")).toBeAbsent();
    })
  );

  it.effect("keeps the flags that it knows out of the browser history", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(search);

      yield* findCheckout(app);

      yield* goToAuditLog(kiosk);

      yield* router.back;

      const saved = yield* savedPage;

      expect(saved).toContain("JumpSearch");

      expect(saved).not.toContain("New checkout");
    })
  );
});

const openWithProblem = Effect.gen(function* () {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  const problem = Locator.text(
    "Louver does not answer. Check your connection."
  );

  yield* Ref.set(mood, "gone");

  yield* app.click(search);

  yield* app.expect(problem).toExist();

  return app;
});

const closeWithProblem = Effect.gen(function* () {
  const app = yield* openWithProblem;
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "well");

  yield* app.keydown(search, "Escape");

  yield* app.expect(search).toHaveAttribute("aria-expanded", "false");

  return app;
});

layer(segments.pipe(Layer.provideMerge(TestGlobalEvents.layer)), {
  buildPerTest: true,
})("the search while the server is gone", (it) => {
  it.effect("says so, and loads again when it opens again", () =>
    Effect.flatMap(closeWithProblem, findCheckout)
  );

  it.effect("is closed after the shortcut until the flags are there", () =>
    Effect.gen(function* () {
      const app = yield* openWithProblem;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "late");

      yield* app.press("k", { ctrl: true });

      yield* app.expect(search).toHaveAttribute("aria-expanded", "false");

      yield* lateAnswer;

      yield* app.expect(search).toHaveAttribute("aria-expanded", "true");
    })
  );

  it.effect("goes nowhere after the person went back to the text", () =>
    Effect.gen(function* () {
      const app = yield* submitEarly("check");
      const router = yield* Router.Router;

      yield* app.press("k", { ctrl: true });

      yield* answers;

      yield* app.expect(search).toHaveAttribute("aria-expanded", "true");

      expect(router.location().url).toBe("/projects/kiosk/segments");
    })
  );

  it.effect("loads again when the shortcut opens it", () =>
    Effect.gen(function* () {
      const app = yield* closeWithProblem;

      yield* app.press("k", { ctrl: true });

      yield* app.expect(search).toHaveAttribute("aria-expanded", "true");

      yield* findCheckout(app);
    })
  );
});

const darkMode = flagOf(2, {
  environments: [serves(), serves({ environmentId: staging.id, on: false })],
  name: NameSchema.make("Dark mode"),
});

const inStaging = browserAt("/projects/kiosk/flags/flag-1?env=staging", {
  flags: [flagOf(1), darkMode],
  isSignedIn: true,
});

layer(inStaging, { buildPerTest: true })(
  "the search beside a flag in Staging",
  (it) => {
    it.effect("shows the state in the environment that it leads to", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(search);

        yield* app.type(search, "dark");

        yield* app.expect(result).toHaveText("Off: Dark modeflag-2");

        yield* app.keydown(search, "Enter");

        expect(router.location().url).toBe(
          "/projects/kiosk/flags/flag-2?env=staging"
        );
      })
    );

    it.effect("is empty after an early Enter that leads to the same flag", () =>
      Effect.gen(function* () {
        const app = yield* submitEarly("flag-1");

        yield* answers;

        yield* app.expect(search).toHaveValue("");
      })
    );

    it.effect("goes on in the input after a press on the cross", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(search);

        yield* app.type(search, "dark");

        yield* app.click(role("button", { name: "Clear the search" }));

        yield* app.expect(search).toHaveValue("");

        yield* app.expect(search).toBeFocused();
      })
    );
  }
);

const twoProjects = browserAt("/projects/kiosk/audit-log", {
  flags: [flagOf(9)],
  isSignedIn: true,
  projects: [kiosk, bakery],
});

layer(twoProjects)("the search after a change of the project", (it) => {
  it.effect("never offers the flags of the project before", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(search);

      yield* app.type(search, "flag");

      yield* app.expect(role("option")).toExist();

      yield* app.keydown(search, "Escape");

      yield* goToAuditLog(bakery);

      yield* Ref.set(mood, "silent");

      yield* app.click(search);

      yield* app.type(search, "flag");

      yield* app.expect(role("option")).toBeAbsent();
    })
  );
});
