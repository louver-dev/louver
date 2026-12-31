import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";

const heading = (name: string) => HtmlLocator.role("heading", { name });
const missing = heading("This flag does not exist");
const page = "/projects/kiosk/flags/nowhere";

const leaveAndLoseServer = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const mood = yield* ServerMood;

  yield* app.expect(missing).toExist();

  yield* leaveFor("/projects/kiosk/audit-log");

  yield* app.expect(heading("Audit log")).toExist();

  yield* Ref.set(mood, "gone");
});

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "the page of a flag that does not exist",
  (it) => {
    it.effect("says after Back that the connection is lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* leaveAndLoseServer(app);

        yield* router.back;

        yield* TestHost.settle;

        yield* app.expect(missing).toExist();

        yield* app
          .expect(Locator.text("Connection lost.", { exact: false }))
          .toExist();
      })
    );

    it.effect("still says so when it opens again without the server", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* leaveAndLoseServer(app);

        yield* leaveFor(page);

        yield* app.expect(missing).toExist();
      })
    );
  }
);
