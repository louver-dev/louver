import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestGlobalEvents from "effect/ui/html/testing/TestGlobalEvents";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import {
  PageLoads,
  alert,
  browserAt,
  goToAuditLog,
  openApp,
} from "../../setup/browser.ts";
import { kiosk, lena } from "../../setup/kiosk.ts";
import {
  brokenQuery,
  callback,
  signedQuery,
} from "../../setup/louver/consent.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const readAll = callback.allowed({ projects: "all", readOnly: true });

const allow = HtmlLocator.role("button", { name: "Allow" });
const refuse = HtmlLocator.role("button", { name: "Refuse" });
const heading = (name: string) => HtmlLocator.role("heading", { name });
const lost = heading("This request does not work any more");
const text = (value: string) => Locator.text(value, { exact: false });

const visit = (query: string, isSignedIn = true) =>
  browserAt(`/consent?${query}`, { isSignedIn }).pipe(
    Layer.provideMerge(TestGlobalEvents.layer)
  );

const openReady = Effect.tap(openApp, () => TestClock.adjust("500 millis"));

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

  it.effect("ignores a press right after the window comes to the front", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const loads = yield* PageLoads;

      yield* app.click(allow);

      yield* app.expectIgnored();

      yield* TestClock.adjust("500 millis");

      yield* TestGlobalEvents.fire("window", "focus");

      yield* app.click(allow);

      yield* app.expectIgnored();

      yield* TestClock.adjust("500 millis");

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), [readAll]);
    })
  );
});

layer(visit(signedQuery))("a request that a person comes back to", (it) => {
  it.effect("waits again before it can be allowed", () =>
    Effect.gen(function* () {
      const app = yield* openReady;
      const loads = yield* PageLoads;
      const router = yield* Router.Router;

      yield* app.expect(allow).toBeEnabled();

      yield* goToAuditLog(kiosk);

      yield* app.expect(allow).toBeAbsent();

      yield* router.back;

      yield* app.click(allow);

      yield* app.expectIgnored();

      yield* TestClock.adjust("500 millis");

      yield* app.click(allow);

      assert.deepStrictEqual(loads.all(), [readAll]);
    })
  );
});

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

        yield* app.expect(HtmlLocator.role("status")).toHaveText(reason);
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
