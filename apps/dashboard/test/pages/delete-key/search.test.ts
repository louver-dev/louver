import { assert, layer } from "@effect/vitest";
import { Forbidden } from "@louver/contracts/project/access";
import { PlacesChanged } from "@louver/contracts/ruleset/key-places";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "#test/setup/away.ts";
import { alert, openApp, savedPage } from "#test/setup/browser.ts";
import { jonas } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading, link } from "#test/setup/pages/by-name.ts";

import { ada, atPage, places, searchFor, sentKeys } from "./found-key.ts";

const { label, role } = HtmlLocator;

const keyField = label("Key", { exact: false });
const manager = role("checkbox", { name: /^manager/u });
const nothingFound = heading("No flag and no segment loses anything");

layer(atPage({ places: Effect.succeed(places) }), { buildPerTest: true })(
  "the search for a key",
  (it) => {
    it.effect("shows what each flag and segment loses", () =>
      Effect.gen(function* () {
        const app = yield* searchFor(ada);

        yield* app
          .expect(
            heading("The key is in one flag, one segment, and 4 older versions")
          )
          .toExist();

        yield* app
          .expect(
            Locator.text(
              "Production loses 2 entries, the key in 3 rules, and one whole rule."
            )
          )
          .toExist();

        yield* app
          .expect(Locator.text(/^One rule looks for the key as a part/u))
          .toExist();

        yield* app
          .expect(Locator.text("3 older versions lose the key."))
          .toExist();

        yield* app
          .expect(link("Name of sale"))
          .toHaveAttribute("href", "/projects/kiosk/flags/sale");
      })
    );

    it.effect("keeps the key out of the address and the history", () =>
      Effect.gen(function* () {
        const app = yield* searchFor(ada);

        yield* visitProfile(app);

        const saved = yield* savedPage;

        assert.include(saved, "WorkspacePages");

        assert.notInclude(saved, ada);
      })
    );

    it.effect("hides what it found as soon as the person types again", () =>
      Effect.gen(function* () {
        const app = yield* searchFor(ada);

        yield* app.type(keyField, "bob");

        yield* app.expect(button("Delete everywhere")).toBeAbsent();
      })
    );

    it.effect.each(["late", "fading"] as const)(
      "forgets a search that is %s if the person types again",
      (slow) =>
        Effect.gen(function* () {
          const mood = yield* ServerMood;
          const app = yield* openApp;

          yield* Ref.set(mood, slow);

          yield* app.type(keyField, ada);

          yield* app.submit(keyField);

          yield* app.type(keyField, "bob");

          yield* TestClock.adjust("10 seconds");

          yield* app.expect(keyField).toHaveValue("bob");

          yield* app.expect(alert).toBeAbsent();

          yield* app.expect(button("Delete everywhere")).toBeAbsent();
        })
    );

    it.effect("keeps the ticks if a search with other ticks fails", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* searchFor(ada);

        yield* Ref.set(mood, "gone");

        yield* app.click(manager);

        yield* app.expect(role("status", { name: "Result" })).toBeFocused();

        yield* Ref.set(mood, "well");

        yield* app.submit(keyField);

        yield* app.expect(manager).toBeChecked(false);
      })
    );

    it.effect("forgets an older search for the same", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* searchFor(ada);

        yield* Effect.forEach(
          ["late", "well", "gone"] as const,
          (next) => Effect.andThen(Ref.set(mood, next), app.click(manager)),
          { concurrency: 1 }
        );

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(alert).toExist();

        yield* app.expect(button("Delete everywhere")).toBeAbsent();
      })
    );

    it.effect.each([
      { other: "Ada@example.com", shown: "Ada@example.com" },
      { other: `${ada}\n`, shown: String.raw`"ada@example.com\n"` },
      { other: `\u00A0${ada}`, shown: String.raw`"\u00a0ada@example.com"` },
    ])(
      "searches and deletes exactly the similar key $shown",
      ({ other, shown }) =>
        Effect.gen(function* () {
          const app = yield* searchFor(ada);

          yield* app.click(button(`${shown} (user)`));

          yield* app.submit(keyField);

          yield* app.click(button("Delete everywhere"));

          yield* app.click(
            button("Delete everywhere").pipe(
              Locator.inside(
                role("alertdialog", {
                  name: `Delete the key ${shown} everywhere?`,
                })
              )
            )
          );

          const searched = yield* sentKeys("search");
          const deleted = yield* sentKeys("delete");

          assert.deepStrictEqual(
            Arr.map([...searched, ...deleted], ({ key }) => key),
            [ada, other, other, other, other]
          );
        })
    );
  }
);

layer(atPage({}), { buildPerTest: true })("a key that is nowhere", (it) => {
  it.effect("has nothing to delete", () =>
    Effect.gen(function* () {
      const app = yield* searchFor("4711");

      yield* app.expect(nothingFound).toExist();

      yield* app.expect(button("Delete everywhere")).toBeAbsent();
    })
  );

  it.effect.each([
    { attributes: "all", key: ada },
    { attributes: [], key: "4711" },
    { attributes: [], key: " 4711" },
    { attributes: [], key: " " },
  ] as const)('is searched exactly as "$key"', ({ attributes, key }) =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(label("Kind"), "team");

      yield* app.type(keyField, key);

      yield* app.submit(keyField);

      const sent = yield* sentKeys("search");

      assert.deepStrictEqual(sent, [{ attributes, key, kind: "team" }]);
    })
  );

  it.effect("has a note about a space around it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      const note = Locator.text(/^Louver searches for "4711 "/u);

      yield* app.type(keyField, "4711 ");

      yield* app.expect(note).toExist();

      yield* app.type(keyField, "4711");

      yield* app.expect(note).toBeAbsent();
    })
  );

  it.effect("needs a name before the search", () =>
    Effect.gen(function* () {
      const app = yield* searchFor("");

      yield* app.expect(keyField).toHaveAttribute("aria-invalid", "true");

      yield* app.expect(nothingFound).toBeAbsent();
    })
  );

  it.effect("stays in the form if the search does not work", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const app = yield* openApp;

      yield* Ref.set(mood, "gone");

      yield* app.type(keyField, "4711");

      yield* app.submit(keyField);

      yield* app.expect(alert).toExist();

      yield* app.expect(keyField).toHaveValue("4711");
    })
  );
});

layer(atPage({ places: new PlacesChanged() }))(
  "a search that gives up",
  (it) => {
    it.effect("asks to search again", () =>
      Effect.gen(function* () {
        const app = yield* searchFor(ada);

        yield* app
          .expect(alert)
          .toHaveText(
            "Somebody is changing a project, so Louver cannot give a sure answer. Search again in a moment."
          );
      })
    );
  }
);

layer(atPage({ places: new Forbidden({ needs: "owner" }) }))(
  "a search of somebody who is no owner any more",
  (it) => {
    it.effect("says why it finds nothing", () =>
      Effect.gen(function* () {
        const app = yield* searchFor(ada);

        yield* app
          .expect(alert)
          .toHaveText(
            "You are not an owner any more, so you cannot search for keys."
          );
      })
    );
  }
);

layer(atPage({}, jonas))("somebody who is no owner", (it) => {
  it.effect("does not find the page", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(heading("This page does not exist")).toExist();

      yield* app.expect(link("Delete a key")).toBeAbsent();
    })
  );
});

layer(
  atPage({
    places: Effect.succeed({
      ...places,
      attributes: [
        { attribute: "manager", kind: "user" },
        { attribute: "manager ", kind: "user" },
      ],
    }),
  })
)("two attributes that differ only in a space", (it) => {
  it.effect("look different", () =>
    Effect.gen(function* () {
      const app = yield* searchFor(ada);

      yield* app
        .expect(role("checkbox", { name: '"manager " user' }))
        .toExist();
    })
  );
});
