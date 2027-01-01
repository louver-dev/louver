import { assert, layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, lena, mira } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";
import {
  flagPage,
  goToHistory,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button, menuItem } from "#test/setup/pages/by-name.ts";

const part = (text: string) => Locator.text(text, { exact: false });

const inHistory = HtmlLocator.role("region", { name: "History" });

const jonasIsGone = {
  ...withNewCheckout,
  people: [lena, mira],
  revisions: savedByJonas([untouched]),
};

layer(browserAt(flagPage, jonasIsGone))(
  "a flag that a removed person changed",
  (it) => {
    it.effect("says so, and in its history too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(part("by Unknown person")).toExist();

        yield* goToHistory;

        yield* app
          .expect(Locator.inside(inHistory, part("by Unknown person")))
          .toExist();
      })
    );
  }
);

const { id: flagId, key, projectId } = flagOf(1);

const byJonas = {
  ...withNewCheckout,
  log: logOf([
    entryOf(
      1,
      AuditEventSchema.cases["flag.updated"].make({ flagId, key, projectId }),
      { actorId: jonas.id }
    ),
  ]),
};

layer(browserAt(`${flagPage}?view=history`, byJonas))(
  "somebody whom an owner removes",
  (it) => {
    it.effect("is gone from the history and the log at once", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        const change = part(`${jonas.name} changed the details`);
        const revision = Locator.inside(inHistory, part(`by ${jonas.name}`));

        yield* app.expect(revision).toExist();

        yield* goToAuditLog(kiosk);

        yield* app.expect(change).toExist();

        yield* router.navigate("/users");

        yield* app.click(button(`Actions for ${jonas.name}`));

        yield* app.click(menuItem("Remove"));

        yield* app.click(
          button("Remove").pipe(Locator.inside(HtmlLocator.role("alertdialog")))
        );

        yield* app.expect(Locator.text(`${jonas.name} is removed.`)).toExist();

        yield* goToAuditLog(kiosk);

        yield* app.expect(part("changed the details")).toExist();

        yield* app.expect(change).toBeAbsent();

        yield* goToHistory;

        yield* app
          .expect(Locator.inside(inHistory, part("by Unknown person")))
          .toExist();

        yield* app.expect(revision).toBeAbsent();
      })
    );
  }
);

const byLena = {
  ...withNewCheckout,
  log: logOf([
    entryOf(
      1,
      AuditEventSchema.cases["flag.updated"].make({ flagId, key, projectId })
    ),
  ]),
  revisions: Arr.map(savedByJonas([untouched]), (revision) => ({
    ...revision,
    actorId: lena.id,
  })),
};

layer(browserAt(`${flagPage}?view=history`, byLena))(
  "the new name of somebody",
  (it) => {
    it.effect("is in the history and in the log at once", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(part(`by ${lena.name}`)).toExist();

        yield* goToAuditLog(kiosk);

        yield* app.expect(part(`${lena.name} changed the details`)).toExist();

        yield* router.navigate("/profile");

        yield* app.type(HtmlLocator.label("Name"), "Lena Hartwig");

        yield* app.click(button("Save name"));

        yield* goToAuditLog(kiosk);

        yield* app.expect(part("Lena Hartwig changed the details")).toExist();

        yield* goToHistory;

        yield* app.expect(part("by Lena Hartwig")).toExist();
      })
    );
  }
);

const askedForPeople = Effect.flatMap(ServerCalls, Ref.get).pipe(
  Effect.map(
    Arr.filter((call) => Arr.contains(["users.find", "users.ofProject"], call))
  )
);

layer(browserAt(flagPage, withNewCheckout))("the people of a flag", (it) => {
  it.effect("load only when somebody picks one of them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(part(`by ${jonas.name}`)).toExist();

      yield* goToAuditLog(kiosk);

      yield* app.expect(button("Person")).toExist();

      const before = yield* askedForPeople;

      yield* app.click(button("Person"));

      yield* app
        .expect(HtmlLocator.role("checkbox", { name: jonas.name }))
        .toExist();

      const after = yield* askedForPeople;

      assert.deepStrictEqual([before, after], [[], ["users.find"]]);
    })
  );
});
