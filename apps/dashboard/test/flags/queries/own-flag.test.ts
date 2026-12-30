import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess } from "../../setup/away.ts";
import {
  browserAt,
  goToAuditLog,
  openApp,
  savedPage,
} from "../../setup/browser.ts";
import { kiosk } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import type { Mood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { asSomebodyElse } from "../../setup/segment-config.ts";

const { role } = HtmlLocator;

const start = {
  ...withNewCheckout,
  flags: [...(withNewCheckout.flags ?? []), flagOf(2)],
};

const connecting = Locator.text("Connection lost.", { exact: false });
const retry = role("button", { name: "Try again" });

const returnWhen = Effect.fnUntraced(function* (mood: Mood) {
  const router = yield* Router.Router;
  const server = yield* ServerMood;

  yield* TestClock.adjust("10 minutes");

  yield* Ref.set(server, mood);

  yield* router.back;

  yield* TestClock.adjust("1 second");
});

const returnWithoutAccess = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* goToAuditLog(kiosk);

  yield* app.expect(role("heading", { name: "Audit log" })).toExist();

  yield* returnWhen("closed");

  yield* app.expect(retry).toExist();
});

const recover = Effect.flatMap(ServerMood, (server) => Ref.set(server, "well"));

layer(browserAt(flagPage, start), { buildPerTest: true })(
  "the page of a flag that a person leaves",
  (it) => {
    const heading = role("heading", { name: "New checkout" });

    it.effect("saves only its own flag in the browser history", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(heading).toExist();

        yield* goToAuditLog(kiosk);

        yield* router.back;

        const saved = yield* savedPage;

        expect(saved).toContain("New checkout");

        expect(saved).not.toContain("Flag 2");
      })
    );

    it.effect("loads the list by itself after it did not load", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(heading).toExist();

        yield* goToAuditLog(kiosk);

        yield* asSomebodyElse((louver) =>
          louver["flags.delete"]({ flagId: flagOf(1).id, projectId: kiosk.id })
        );

        yield* returnWhen("down");

        yield* app.expect(heading).toExist();

        yield* app.expect(connecting).toExist();

        yield* recover;

        yield* TestClock.adjust("2 minutes");

        yield* app.expect(heading).toBeAbsent();
      })
    );

    it.effect("hides the flag once the server refuses the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(heading).toExist();

        yield* returnWithoutAccess(app);

        yield* app.expect(heading).toBeAbsent();

        yield* Ref.set(server, "gone");

        yield* app.click(retry);

        yield* TestClock.adjust("1 minute");

        yield* app.expect(heading).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flagPage, start))(
  "the page of a flag whose project the server refuses while it is open",
  (it) => {
    it.effect("hides the flag, and saves nothing of it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const heading = role("heading", { name: "New checkout" });

        yield* app.expect(heading).toExist();

        yield* loseAccess;

        yield* app.expect(heading).toBeAbsent();

        yield* app.expect(retry).toExist();

        yield* goToAuditLog(kiosk);

        yield* router.back;

        const saved = yield* savedPage;

        expect(saved).not.toContain("New checkout");
      })
    );
  }
);

layer(browserAt("/projects/kiosk/flags", start), { buildPerTest: true })(
  "the list of flags that a person leaves",
  (it) => {
    it.effect("shows no flag once the server refuses the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const flag = role("link", { name: "New checkout" });

        yield* app.expect(flag).toExist();

        yield* returnWithoutAccess(app);

        yield* app.expect(flag).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/projects/kiosk/flags/no-flag", start), {
  buildPerTest: true,
})("the page of a flag that does not exist", (it) => {
  it.effect("says that the flags did not load, and loads them again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const missing = role("heading", { name: "This flag does not exist" });

      yield* app.expect(missing).toExist();

      yield* goToAuditLog(kiosk);

      yield* returnWhen("down");

      yield* app.expect(missing).toBeAbsent();

      yield* recover;

      yield* app.click(retry);

      yield* TestClock.adjust("1 minute");

      yield* app.expect(missing).toExist();
    })
  );
});
