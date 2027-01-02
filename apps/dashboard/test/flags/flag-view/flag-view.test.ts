import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { bakery, jonas, kiosk, mira } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  flagPage,
  goToHistory,
  goToNightCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const at = (url: string, start = withNewCheckout) => browserAt(url, start);

const back = role("link", { name: "Flags" }).pipe(
  Locator.inside(Locator.tag("main"))
);

const takeOver = role("group", { name: "Take over from" });
const asViewer = { ...withNewCheckout, user: mira };

layer(at(flagPage, asViewer), { buildPerTest: true })(
  "the page of a flag",
  (it) => {
    it.effect(
      "says a viewer who gets what, and lets nobody change it by chance",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app
            .expect(role("heading", { name: "New checkout" }))
            .toExist();

          yield* app.expect(Locator.text("Person is ann")).toExist();

          yield* app.expect(Locator.text("Segment is Beta testers")).toExist();

          yield* app
            .expect(role("group", { name: "Rule 1 serves" }))
            .toHaveText("On12.5%Off87.5%");

          yield* app.expect(role("switch")).toBeAbsent();

          yield* app
            .expect(role("button", { name: "Edit details" }))
            .toBeAbsent();

          yield* app.expect(role("button", { name: "Delete" })).toBeAbsent();

          yield* app.expect(takeOver).toBeAbsent();

          yield* app
            .expect(
              Locator.text(
                "You can only read this project. Ask an admin for a higher role."
              )
            )
            .toExist();
        })
    );

    it.effect("shows a viewer which row decides, and every old version", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const person = HtmlLocator.label("Person");

        yield* app.type(person, "ann");

        yield* app.submit(person);

        yield* app.expect(Locator.text("Decides")).toExist();

        yield* goToHistory;

        yield* app.expect(role("link", { name: "Version 1" })).toExist();

        yield* app.expect(button(/^Put version/u)).toBeAbsent();
      })
    );
  }
);

layer(at(flagPage, { ...withNewCheckout, isForAdmins: true, user: jonas }))(
  "a flag that only admins change",
  (it) => {
    it.effect("says so to an editor", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(
            Locator.text("Only admins can change flags in", { exact: false })
          )
          .toExist();

        yield* app.expect(role("switch")).toBeAbsent();
      })
    );
  }
);

layer(at(`${flagPage}?env=staging`))(
  "the rules of a flag in one environment",
  (it) => {
    it.effect("can come from every other one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const offered = Locator.inside(takeOver);

        yield* app.expect(button("Production").pipe(offered)).toExist();

        yield* app.expect(button("Staging").pipe(offered)).toBeAbsent();
      })
    );
  }
);

const giveJonas = (as: "admin" | "viewer") =>
  asSomebodyElse((louver) =>
    louver["members.set"]({ projectId: kiosk.id, role: as, userId: jonas.id })
  ).pipe(
    Effect.andThen(TestClock.adjust("2 minutes")),
    Effect.andThen(comeBack)
  );

layer(at(flagPage, { ...withNewCheckout, user: jonas }))(
  "a flag whose reader gets another role",
  (it) => {
    it.effect("offers what the new role can do when they come back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const edit = role("button", { name: "Edit details" });

        yield* app.expect(edit).toExist();

        yield* giveJonas("viewer");

        yield* app.expect(edit).toBeAbsent();

        yield* app.expect(role("switch")).toBeAbsent();

        yield* giveJonas("admin");

        yield* app.expect(edit).toExist();
      })
    );
  }
);

layer(at(`${flagPage}?view=history`), { buildPerTest: true })(
  "the history of a flag",
  (it) => {
    it.effect("says what each change was", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("link", { name: "History 2" }))
          .toHaveAttribute("aria-current", "true");

        yield* app.expect(Locator.text("New rule at place 1")).toExist();

        yield* app.expect(Locator.text("Flag turned on")).toExist();
      })
    );
  }
);

layer(at(`${flagPage}?env=staging&view=variants`), { buildPerTest: true })(
  "a flag in another environment",
  (it) => {
    it.effect("keeps the environment in every link", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text("Not configured in Staging yet"))
          .toExist();

        yield* app.expect(role("cell", { name: "true" })).toExist();

        yield* app
          .expect(role("link", { name: "Rules" }))
          .toHaveAttribute("href", `${flagPage}?env=staging`);

        yield* app
          .expect(back)
          .toHaveAttribute("href", "/projects/kiosk/flags?env=staging");
      })
    );
  }
);

layer(at("/projects/kiosk/flags?query=check"), { buildPerTest: true })(
  "the way back from a flag",
  (it) => {
    it.effect("leads to the list as it was", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.submit(role("searchbox"));

        yield* app
          .expect(back)
          .toHaveAttribute("href", "/projects/kiosk/flags?query=check");
      })
    );
  }
);

layer(
  at("/projects/bakery/flags?query=check", {
    ...withNewCheckout,
    projects: [kiosk, bakery],
  })
)("the way back from a flag of another project", (it) => {
  it.effect("does not take the search along", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* leaveFor(flagPage);

      yield* app.expect(back).toHaveAttribute("href", "/projects/kiosk/flags");
    })
  );
});

layer(at("/projects/kiosk/flags/flag-9"), { buildPerTest: true })(
  "a flag that is not there",
  (it) => {
    it.effect("says so and leads to the list", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("heading", { name: "This flag does not exist" }))
          .toExist();

        yield* app
          .expect(role("link", { name: "Show all flags" }))
          .toHaveAttribute("href", "/projects/kiosk/flags");
      })
    );
  }
);

layer(at(flagPage), { buildPerTest: true })(
  "a flag that is newer than the list in the tab",
  (it) => {
    it.effect("is not called missing while the tab connects again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();

        yield* Ref.set(server, "deaf");

        yield* TestClock.adjust("1 minute");

        yield* createNightCheckout;

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();

        yield* goToNightCheckout;

        yield* app.expect(role("button", { name: "Project Kiosk" })).toExist();

        yield* app
          .expect(role("heading", { name: "This flag does not exist" }))
          .toBeAbsent();

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app
          .expect(role("heading", { name: "Night checkout" }))
          .toExist();
      })
    );
  }
);
