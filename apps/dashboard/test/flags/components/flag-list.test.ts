import { expect, layer } from "@effect/vitest";
import { nobody } from "@louver/contracts/flag/maintainer";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { staging } from "#test/setup/kiosk.ts";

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
  flagOf(2, {
    maintainerId: nobody,
    name: NameSchema.make("Apple Pay"),
    tags: ["Billing"],
  }),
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

const search = role("searchbox", { name: "Search flags" });
const checkout = role("link", { name: "New checkout" });

const tagFilter = Locator.inside(
  role("group", { name: "Filter" }),
  role("button", { name: /^Tag/u })
);

const applePay = role("link", { name: "Apple Pay" });

layer(flagsPage, { buildPerTest: true })("the search of the list", (it) => {
  it.effect("keeps the text in the address, and opens the best flag", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.type(search, "bill");

      yield* app.expect(checkout).toBeAbsent();

      yield* app.expect(applePay).toExist();

      yield* app.expect(Locator.text("1 of 2 flags")).toExist();

      expect(router.location().url).toBe("/projects/kiosk/flags?query=bill");

      yield* app.submit(search);

      expect(router.location().url).toBe("/projects/kiosk/flags/flag-2");
    })
  );

  it.effect("says that nothing fits, and shows all flags again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(search, "segment");

      yield* app.expect(role("heading", { name: "No flag found" })).toExist();

      yield* app.click(
        Locator.inside(
          role("search"),
          role("button", { name: "Clear the search" })
        )
      );

      yield* app.expect(search).toHaveValue("");

      yield* app.expect(search).toBeFocused();

      yield* app.expect(checkout).toExist();
    })
  );
});

layer(flagsPage, { buildPerTest: true })("the filters of the list", (it) => {
  it.effect("puts the picks into the address, and takes them back", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(tagFilter);

      yield* app.click(role("checkbox", { name: "Billing 1" }));

      yield* app.expect(checkout).toBeAbsent();

      expect(router.location().url).toBe("/projects/kiosk/flags?tag=Billing");

      yield* app.click(role("button", { name: "Remove the filter Tag" }));

      yield* app.expect(checkout).toExist();

      yield* app.expect(applePay).toExist();
    })
  );

  it.effect("keeps a filter open after a pick, and closes it after Back", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(tagFilter);

      yield* app.click(role("checkbox", { name: "Billing 1" }));

      yield* app.expect(checkout).toBeAbsent();

      yield* app.expect(tagFilter).toHaveAttribute("aria-expanded", "true");

      yield* router.back;

      yield* app.expect(checkout).toExist();

      yield* app.expect(tagFilter).toHaveAttribute("aria-expanded", "false");
    })
  );

  it.effect("says how many results the filters leave out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(tagFilter);

      yield* app.click(role("checkbox", { name: "Billing 1" }));

      yield* app.type(search, "checkout");

      yield* app
        .expect(
          Locator.text("“checkout” fits 1 flag that the filters leave out.")
        )
        .toExist();

      yield* app.click(role("button", { name: "Remove filters" }));

      yield* app.expect(checkout).toExist();
    })
  );

  it.effect("has them all in one sheet for a phone", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Filter" }));

      yield* app.click(role("checkbox", { name: "Nobody 1" }));

      yield* app.change(HtmlLocator.label("Sort"), "name");

      yield* app.click(role("button", { name: "Show 1 flag" }));

      yield* app
        .expect(role("columnheader", { name: "Name" }))
        .toHaveAttribute("aria-sort", "ascending");

      yield* app.expect(applePay).toExist();

      yield* app.expect(checkout).toBeAbsent();
    })
  );
});

layer(browserAt(inStaging, { flags, isSignedIn: true }), {
  buildPerTest: true,
})("another environment", (it) => {
  it.effect("shows what the flags do there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;
      const inProduction = role("cell", { name: /^39% On/u });

      yield* app.expect(role("cell", { name: "On for everyone" })).toExist();

      yield* app.expect(inProduction).toBeAbsent();

      yield* router.navigate("/projects/kiosk/flags?env=production");

      yield* app.expect(inProduction).toExist();
    })
  );
});
