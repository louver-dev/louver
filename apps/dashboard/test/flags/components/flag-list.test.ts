import { layer } from "@effect/vitest";
import { nobody } from "@louver/contracts/flag/maintainer";
import { NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { staging } from "../../setup/kiosk.ts";
import { flagOf, serves } from "../../setup/overview.ts";

const flags = [
  flagOf(1, {
    environments: [
      serves({
        fallthrough: {
          kind: "user",
          split: [
            { variant: "on", weight: 38_600 },
            { variant: "off", weight: 61_400 },
          ],
          type: "rollout",
        },
        rules: 2,
        targets: 1,
      }),
      serves({ environmentId: staging.id }),
    ],
    maintainerId: UserIdSchema.make("someone-who-left"),
    name: NameSchema.make("New checkout"),
  }),
  flagOf(2, { maintainerId: nobody, name: NameSchema.make("Apple Pay") }),
];

const { role } = HtmlLocator;

const inStaging = "/projects/kiosk/flags?env=staging";

const flagsPage = browserAt("/projects/kiosk/flags", {
  flags,
  isSignedIn: true,
});

layer(flagsPage, { buildPerTest: true })("the flag list", (it) => {
  it.effect("says what each flag does in the environment", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(
          role("cell", { name: "39% On, 2 rules, individual exceptions" })
        )
        .toExist();

      yield* app.expect(role("cell", { name: "Unknown person" })).toExist();

      yield* app
        .expect(role("link", { name: "Production" }))
        .toHaveAttribute("aria-current", "true");

      yield* app
        .expect(role("link", { name: "Staging" }))
        .toHaveAttribute("href", inStaging);
    })
  );

  it.effect("sorts by a column, and groups by state again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const group = role("rowheader", { name: "Not configured 1" });
      const head = role("columnheader", { name: "Name" });
      const grouped = role("button", { name: "Group by state" });

      yield* app.expect(group).toExist();

      yield* app.click(role("button", { name: "Name" }));

      yield* app.expect(head).toHaveAttribute("aria-sort", "ascending");

      yield* app.expect(group).toBeAbsent();

      yield* app.click(role("button", { name: "Name" }));

      yield* app.expect(head).toHaveAttribute("aria-sort", "descending");

      yield* app.click(grouped);

      yield* app.expect(group).toExist();

      yield* app.expect(grouped).toHaveAttribute("aria-pressed", "true");
    })
  );
});

layer(browserAt(inStaging, { flags, isSignedIn: true }), {
  buildPerTest: true,
})("another environment", (it) => {
  it.effect("shows what the flags do there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(role("cell", { name: "On for everyone" })).toExist();
    })
  );
});

const empty = browserAt("/projects/kiosk/flags", { isSignedIn: true });

layer(empty, { buildPerTest: true })("a project without flags", (it) => {
  it.effect("says so", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(role("heading", { name: "No flag yet" })).toExist();

      yield* app.expect(role("table")).toBeAbsent();
    })
  );
});
