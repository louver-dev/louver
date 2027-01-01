import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestGlobalEvents from "effect/ui/html/testing/TestGlobalEvents";
import * as Locator from "effect/ui/testing/Locator";

import { allProjects, tooEarly } from "#test/assistants/limits-choice.ts";
import { returnLater, visitProfile } from "#test/setup/away.ts";
import { PageLoads, alert, browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk, lena } from "#test/setup/kiosk.ts";
import {
  brokenQuery,
  callback,
  signedQuery,
} from "#test/setup/louver/consent.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { withArcades } from "#test/setup/pages/project-list.ts";

const readAll = callback.allowed({ projects: "all", readOnly: true });

const allow = HtmlLocator.role("button", { name: "Allow" });
const refuse = HtmlLocator.role("button", { name: "Refuse" });
const lost = heading("This request does not work any more");
const text = (value: string) => Locator.text(value, { exact: false });

const visit = (query: string, isSignedIn = true) =>
  browserAt(`/consent?${query}`, { isSignedIn }).pipe(
    Layer.provideMerge(TestGlobalEvents.layer)
  );

const openReady = Effect.tap(openApp, () => TestClock.adjust("500 millis"));

const expectIgnoredAfter = Effect.fnUntraced(function* <A, E, R>(
  comeBack: (app: Effect.Success<typeof openApp>) => Effect.Effect<A, E, R>
) {
  const app = yield* openApp;
  const loads = yield* PageLoads;

  yield* app.click(allow);

  yield* app.expectIgnored();

  yield* TestClock.adjust("500 millis");

  yield* comeBack(app);

  yield* app.click(allow);

  yield* app.expectIgnored();

  yield* TestClock.adjust("500 millis");

  yield* app.click(allow);

  assert.deepStrictEqual(loads.all(), [readAll]);
});

layer(visit(signedQuery), { buildPerTest: true })("AnswerRequest", (it) => {
  it.effect("says who asks, in the words of the assistant", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(text("assistant.example")).toExist();

      yield* app.expect(text("Claude Code")).toExist();

      yield* app.expect(text("The assistant chose its name itself")).toExist();

      yield* app.expect(text("a program on this device")).toExist();

      yield* app.expect(text(lena.email)).toExist();
    })
  );

  it.effect("goes back to the assistant with the access", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), [readAll]);

      yield* app.expect(heading("Access allowed")).toExist();
    })
  );

  it.effect("lets the assistant use only the projects that it needs", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;
      const all = HtmlLocator.label("All projects", { exact: false });

      yield* app
        .expect(HtmlLocator.label("Read only", { exact: false }))
        .toBeChecked();

      yield* app.change(all, { checked: false });

      yield* app.click(allow);

      yield* app.expect(text("Choose at least one project.")).toExist();

      assert.deepStrictEqual(loads.all(), []);

      yield* app.change(HtmlLocator.label("Kiosk"), { checked: true });

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), [
        callback.allowed({ projects: [kiosk.id], readOnly: true }),
      ]);
    })
  );

  it.effect("goes back to the assistant without access", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;

      yield* app.click(refuse);

      assert.deepStrictEqual(loads.all(), [callback.refused]);

      yield* app.expect(heading("Access refused")).toExist();
    })
  );

  it.effect("waits for a new list of projects after the last one failed", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "listless");

      yield* returnLater;

      yield* TestClock.adjust("500 millis");

      yield* app.expect(alert).toHaveText("Your projects did not load.");

      yield* app.expect(allow).toHaveAttribute("aria-disabled", "true");

      yield* Ref.set(mood, "well");

      yield* app.click(button("Try again"));

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), [readAll]);
    })
  );

  it.effect("ignores a press right after the window comes to the front", () =>
    expectIgnoredAfter(() => TestGlobalEvents.fire("window", "focus"))
  );

  it.effect("ignores a press right after the person comes back", () =>
    expectIgnoredAfter(visitProfile)
  );
});

layer(visit(signedQuery), { buildPerTest: true })(
  "a request while the projects do not load",
  (it) => {
    it.effect("says so in the form, and can still be refused", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "listless");

        const app = yield* openReady;
        const loads = yield* PageLoads;

        yield* app.expect(alert).toHaveText("Your projects did not load.");

        yield* app.expect(button("Try again")).toHaveCount(1);

        yield* app.expect(HtmlLocator.role("main")).toHaveCount(1);

        yield* app.expect(allow).toHaveAttribute("aria-disabled", "true");

        yield* app.click(refuse);

        assert.deepStrictEqual(loads.all(), [callback.refused]);
      })
    );
  }
);

layer(visit(brokenQuery), { buildPerTest: true })(
  "an answer that does not arrive",
  (it) => {
    it.effect("can be sent again", () =>
      Effect.gen(function* () {
        const app = yield* openReady;

        yield* app.click(allow);

        yield* app
          .expect(alert)
          .toHaveText(/^Louver did not answer\. It may have worked anyway/u);

        yield* app.expect(allow).toBeEnabled();
      })
    );
  }
);

layer(visit(signedQuery), { buildPerTest: true })(
  "a request that cannot load",
  (it) => {
    it.effect.each([
      {
        mood: "broken",
        reason: "An error happened on the server. It is not your fault.",
      },
      {
        mood: "busy",
        reason: "Too many attempts. Wait a moment, then try again.",
      },
      {
        mood: "gone",
        reason: "Louver does not answer. Check your connection.",
      },
    ] as const)("says why when the server is $mood", ({ mood, reason }) =>
      Effect.gen(function* () {
        const server = yield* ServerMood;

        yield* Ref.set(server, mood);

        const app = yield* openApp;

        yield* app
          .expect(
            HtmlLocator.role("status").pipe(
              Locator.inside(HtmlLocator.role("main"))
            )
          )
          .toHaveText(reason);
      })
    );
  }
);

layer(visit(`${signedQuery}b`))("a request with a wrong signature", (it) => {
  it.effect("gets no access", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), []);

      yield* app.expect(lost).toExist();
    })
  );
});

layer(visit("client_id=https%3A%2F%2Fassistant.example%2Fclient.json"), {
  buildPerTest: true,
})("a request without a signature", (it) => {
  it.effect("asks nothing", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(lost).toExist();

      yield* app.expect(allow).toBeAbsent();
    })
  );
});

layer(visit(signedQuery, false), { buildPerTest: true })(
  "a request after the session is over",
  (it) => {
    it.effect("loads the page again, which leads to the sign-in", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* app.expect(allow).toBeAbsent();

        assert.include(loads.all(), `/consent?${signedQuery}`);
      })
    );
  }
);

layer(visit(signedQuery), { buildPerTest: true })(
  "a request when somebody else signs in from another tab",
  (it) => {
    it.effect("gets no access, and the page loads again", () =>
      Effect.gen(function* () {
        const app = yield* openReady;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "taken");

        yield* app.click(allow);

        assert.deepStrictEqual(loads.all(), [`/consent?${signedQuery}`]);
      })
    );
  }
);

layer(
  browserAt(`/consent?${signedQuery}`, {
    ...withArcades(12),
    isSignedIn: true,
  }).pipe(Layer.provideMerge(TestGlobalEvents.layer)),
  { buildPerTest: true }
)("a request while the person chooses among 13 projects", (it) => {
  it.effect("loads the page again when the session ends", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;
      const mood = yield* ServerMood;

      yield* app.change(allProjects, { checked: false });

      yield* Ref.set(mood, "forgetful");

      yield* app.change(HtmlLocator.label("Kiosk", { exact: false }), {
        checked: true,
      });

      assert.deepStrictEqual(loads.all(), [`/consent?${signedQuery}`]);
    })
  );

  it.effect("does not say after Back that a press was too early", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;
      const mood = yield* ServerMood;

      yield* app.change(allProjects, { checked: false });

      yield* Ref.set(mood, "lagging");

      yield* app.change(HtmlLocator.label("Kiosk", { exact: false }), {
        checked: true,
      });

      yield* app.click(allow);

      yield* app.expect(tooEarly).toExist();

      yield* visitProfile(app);

      yield* app.expect(text("One project chosen")).toExist();

      yield* app.expect(tooEarly).toBeAbsent();

      yield* TestClock.adjust("10 seconds");

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), [
        callback.allowed({ projects: [kiosk.id], readOnly: true }),
      ]);
    })
  );
});
