import { describe, layer } from "@effect/vitest";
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

const kinds = [
  {
    page: "/projects/kiosk/flags/nowhere",
    title: "This flag does not exist",
    type: "flag",
  },
  {
    page: "/projects/kiosk/segments/nobody",
    title: "This segment does not exist",
    type: "segment",
  },
];

const leaveAndLoseServer = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  title: string
) {
  const mood = yield* ServerMood;

  yield* app.expect(heading(title)).toExist();

  yield* leaveFor("/projects/kiosk/audit-log");

  yield* app.expect(heading("Audit log")).toExist();

  yield* Ref.set(mood, "gone");
});

describe.each(kinds)("the page of a $type", ({ page, title }) => {
  layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
    "that does not exist",
    (it) => {
      it.effect("says after Back that the connection is lost", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* leaveAndLoseServer(app, title);

          yield* router.back;

          yield* TestHost.settle;

          yield* app.expect(heading(title)).toExist();

          yield* app
            .expect(Locator.text("Connection lost.", { exact: false }))
            .toExist();
        })
      );

      it.effect("still says so when it opens again without the server", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* leaveAndLoseServer(app, title);

          yield* leaveFor(page);

          yield* app.expect(heading(title)).toExist();
        })
      );
    }
  );
});
