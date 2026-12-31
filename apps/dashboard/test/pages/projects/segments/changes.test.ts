import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { goToBeta, saveBeta } from "#test/setup/segment-config.ts";
import { english } from "#test/setup/translators.ts";

const { label, role } = HtmlLocator;

const list = "/projects/kiosk/segments";
const beta = role("link", { name: "Beta testers" });
const button = (name: string) => role("button", { name });
const cell = (name: RegExp | string) => role("cell", { name });
const cannotSearch = Locator.text(english.text("connection.cannotSearch"));

layer(browserAt(list, { isSignedIn: true }), { buildPerTest: true })(
  "the list of segments after a change",
  (it) => {
    it.effect("names the environment of the segments that it shows", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const server = yield* ServerMood;

        const waiting = Locator.className("opacity-60");

        yield* app.expect(cell("1 included, 1 rule")).toExist();

        yield* app.expect(waiting).toBeAbsent();

        yield* Ref.set(server, "gone");

        yield* router.navigate(`${list}?env=staging`);

        yield* app.expect(cannotSearch).toExist();

        yield* app.expect(cell("1 included, 1 rule")).toExist();

        yield* app.expect(waiting).toHaveAttribute("aria-busy", "true");

        yield* app.expect(role("table", { name: /in Production/u })).toExist();

        yield* app
          .expect(role("link", { name: "Production" }))
          .toHaveAttribute("aria-current", "true");

        yield* app
          .expect(beta)
          .toHaveAttribute("href", `${list}/beta?env=production`);

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(cell("empty")).toExist();

        yield* app
          .expect(role("link", { name: "Staging" }))
          .toHaveAttribute("aria-current", "true");
      })
    );

    it.effect(
      "has a segment that the person created without a live connection",
      () =>
        Effect.gen(function* () {
          const server = yield* ServerMood;

          yield* Ref.set(server, "deaf");

          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* router.navigate(`${list}?env=staging`);

          yield* app.expect(beta).toExist();

          yield* app.click(button("New segment"));

          yield* app.type(label("Name"), "Staff");

          yield* app.submit(label("Name"));

          yield* app.expect(role("table")).toBeAbsent();

          expect(router.location().url).toBe(`${list}/staff?env=staging`);

          yield* router.back;

          yield* app.expect(role("link", { name: "Staff" })).toExist();
        })
    );

    it.effect("marks a draft, but only in its environment", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        const mark = Locator.text("Draft").pipe(
          Locator.inside(role("rowheader"))
        );

        yield* goToBeta();

        yield* app.click(button("Add keys"));

        yield* app.type(label("Keys"), "ann");

        yield* app.submit(label("Keys"));

        yield* router.navigate(list);

        yield* app.expect(mark).toExist();

        yield* router.navigate(`${list}?env=staging`);

        yield* app.expect(cell("empty")).toExist();

        yield* app.expect(mark).toBeAbsent();
      })
    );

    it.effect("has the new name of a person", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* saveBeta({ excluded: [], included: [], rules: [] });

        yield* app.expect(cell(new RegExp(lena.name, "u"))).toExist();

        yield* router.navigate("/profile");

        yield* app.type(label("Name"), "Lena Hartwig");

        yield* app.click(button("Save name"));

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* router.back;

        yield* app.expect(cell(/Lena Hartwig/u)).toExist();
      })
    );
  }
);

layer(browserAt(`${list}/beta`, { isSignedIn: true, newsDelay: "1 minute" }))(
  "the list of segments after a person had one open",
  (it) => {
    it.effect("leads to a new segment that the page did not hear of yet", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app
          .expect(role("heading", { name: "Who belongs to the segment" }))
          .toExist();

        yield* router.navigate(list);

        yield* app.click(button("New segment"));

        yield* app.type(label("Name"), "Staff");

        yield* app.submit(label("Name"));

        yield* app.expect(role("heading", { name: "Staff" })).toExist();
      })
    );
  }
);
