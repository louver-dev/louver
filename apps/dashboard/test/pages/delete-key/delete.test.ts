import { assert, layer } from "@effect/vitest";
import { Forbidden } from "@louver/contracts/project/access";
import { PlacesChanged } from "@louver/contracts/ruleset/key-places";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { alert } from "#test/setup/browser.ts";
import { noPlaces } from "#test/setup/louver/rules/context-keys.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading, link } from "#test/setup/pages/by-name.ts";

import {
  ada,
  atPage,
  deleteEverywhere,
  places as everywhere,
  searchFor,
  sentKeys,
} from "./found-key.ts";

const { label, role } = HtmlLocator;

const keyField = label("Key", { exact: false });
const manager = role("checkbox", { name: /^manager/u });

const places = Effect.succeed(everywhere);
const onlyThings = { ...noPlaces, things: everywhere.things };

const onlyOlder = Effect.succeed({
  ...everywhere,
  state: "2",
  things: Arr.drop(everywhere.things, 1),
});

const deleteAda = Effect.tap(searchFor(ada), deleteEverywhere);

const deleted =
  "Louver deleted the key from one flag, one segment, and 4 older versions.";

layer(
  atPage({
    places,
    placesAfter: Effect.succeed({ ...everywhere, things: [] }),
  }),
  { buildPerTest: true }
)("the deletion of a key", (it) => {
  it.effect("shows what is left", () =>
    Effect.gen(function* () {
      const app = yield* deleteAda;

      yield* app
        .expect(Locator.text(`${deleted} This is what is left.`))
        .toExist();

      yield* app.expect(link("Name of sale")).toExist();

      yield* app.expect(button("Ada@example.com (user)")).toExist();
    })
  );

  it.effect("stops everything else until the answer is there", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const app = yield* searchFor(ada);

      yield* Ref.set(mood, "late");

      yield* deleteEverywhere(app);

      yield* app
        .expect(
          Locator.text("Louver is deleting the key. This can take a while.")
        )
        .toExist();

      yield* app.expect(button("Delete everywhere")).toBeAbsent();

      yield* app.expect(button("Ada@example.com (user)")).toBeAbsent();

      yield* app.expect(keyField).toHaveAttribute("readonly");

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(Locator.text(/^Louver deleted the key/u)).toExist();
    })
  );

  it.effect("leaves the focus where the person went in the meantime", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const app = yield* searchFor(ada);

      yield* Ref.set(mood, "late");

      yield* deleteEverywhere(app);

      yield* app.focus(keyField);

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(Locator.text(/^Louver deleted the key/u)).toExist();

      yield* app.expect(keyField).toBeFocused();
    })
  );

  it.effect("does not promise what it has not found yet", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const app = yield* searchFor(ada);

      yield* Ref.set(mood, "behind");

      yield* deleteEverywhere(app);

      yield* Ref.set(mood, "fading");

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(Locator.text(deleted)).toExist();

      yield* TestClock.adjust("10 seconds");

      yield* app
        .expect(Locator.text(`${deleted} Something can be left.`))
        .toExist();
    })
  );

  it.effect("asks for a new search after a lost answer", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const app = yield* searchFor(ada);

      yield* Ref.set(mood, "mute");

      yield* deleteEverywhere(app);

      yield* app
        .expect(Locator.text(/^Louver did not answer\. It may still/u))
        .toExist();

      yield* app.expect(button("Delete everywhere")).toBeAbsent();

      yield* app.submit(keyField);

      yield* app
        .expect(heading("No flag and no segment loses anything"))
        .toExist();
    })
  );
});

layer(
  atPage({
    places: Effect.succeed({ ...everywhere, similar: [], texts: [] }),
    placesAfter: Effect.succeed({
      ...noPlaces,
      attributes: everywhere.attributes,
    }),
  }),
  { buildPerTest: true }
)("an attribute that the person unticks", (it) => {
  it.effect.each(["late", "fading"] as const)(
    "stays out if the search before is %s",
    (slow) =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* searchFor(ada);

        yield* Ref.set(mood, slow);

        yield* app.click(manager);

        yield* Ref.set(mood, "well");

        yield* app.click(role("checkbox", { name: /^email/u }));

        yield* TestClock.adjust("10 seconds");

        yield* deleteEverywhere(app);

        const [sent] = yield* sentKeys("delete");

        assert.deepStrictEqual(sent?.attributes, []);
      })
  );

  it.effect("keeps the key, and the page says so", () =>
    Effect.gen(function* () {
      const app = yield* searchFor(ada);

      yield* app.click(manager);

      yield* app.expect(manager).toBeChecked(false);

      yield* deleteEverywhere(app);

      const [sent] = yield* sentKeys("delete");

      assert.deepStrictEqual(sent?.attributes, [
        { attribute: "email", kind: "user" },
      ]);

      yield* app.expect(Locator.text(/This is what is left\.$/u)).toExist();

      yield* app.expect(manager).toBeChecked(false);
    })
  );
});

layer(
  atPage({
    places: Effect.succeed({ ...everywhere, similar: [], texts: [] }),
    placesAfter: Effect.succeed(noPlaces),
  })
)("an attribute whose rule goes with the key", (it) => {
  it.effect("leaves nothing, and the page forgets the key", () =>
    Effect.gen(function* () {
      const app = yield* searchFor(ada);

      yield* app.click(manager);

      yield* deleteEverywhere(app);

      yield* app.expect(Locator.text(deleted)).toExist();

      yield* app.expect(keyField).toHaveValue("");
    })
  );
});

layer(atPage({ places: Effect.succeed(onlyThings) }))(
  "a key that goes everywhere",
  (it) => {
    it.effect("is gone after a question", () =>
      Effect.gen(function* () {
        const app = yield* deleteAda;

        yield* app.expect(Locator.text(deleted)).toExist();

        yield* app
          .expect(link("Show it in the audit log"))
          .toHaveAttribute("href", "/audit-log");

        yield* app.expect(keyField).toHaveValue("");
      })
    );
  }
);

layer(
  atPage({
    places,
    deletion: new PlacesChanged(),
    placesAfter: onlyOlder,
  })
)("a change after the search", (it) => {
  it.effect("does not start, and shows the new places", () =>
    Effect.gen(function* () {
      const app = yield* deleteAda;

      yield* app
        .expect(Locator.text(/so Louver did not start the deletion\./u))
        .toExist();

      yield* app
        .expect(heading("The key is in one segment and one older version"))
        .toExist();

      yield* app.expect(role("alertdialog")).toBeAbsent();
    })
  );
});

layer(
  atPage({
    places: Effect.succeed(onlyThings),
    deletion: Effect.succeed({ isGone: false }),
    placesAfter: onlyOlder,
  })
)("a key that somebody saves again meanwhile", (it) => {
  it.effect("is on the page again", () =>
    Effect.gen(function* () {
      const app = yield* deleteAda;

      yield* app.expect(Locator.text(/so it can be back\./u)).toExist();

      yield* app
        .expect(heading("The key is in one segment and one older version"))
        .toExist();
    })
  );
});

layer(
  atPage({
    places,
    deletion: Effect.succeed({ isGone: false }),
    placesAfter: Effect.succeed(noPlaces),
  })
)("a deletion that Louver could not check at first", (it) => {
  it.effect("is complete if the next search finds nothing", () =>
    Effect.gen(function* () {
      const app = yield* deleteAda;

      yield* app.expect(Locator.text(deleted)).toExist();

      yield* app.expect(keyField).toHaveValue("");
    })
  );
});

layer(
  atPage({
    places,
    placesAfter: Effect.succeed({ ...onlyThings, state: "2" }),
  })
)("a key that comes back right after the deletion", (it) => {
  it.effect("is on the page, although nothing else is left", () =>
    Effect.gen(function* () {
      const app = yield* deleteAda;

      yield* app.expect(button("Delete everywhere")).toExist();

      yield* app.expect(keyField).toHaveValue(ada);
    })
  );
});

layer(atPage({ deletion: new Forbidden({ needs: "owner" }), places }))(
  "somebody who is no owner any more",
  (it) => {
    it.effect("reads that Louver stopped", () =>
      Effect.gen(function* () {
        const app = yield* deleteAda;

        yield* app
          .expect(Locator.text(/^You are not an owner any more/u))
          .toExist();
      })
    );
  }
);

layer(
  atPage({
    places,
    deletion: Effect.succeed({ isGone: false }),
    placesAfter: new PlacesChanged(),
  })
)("a search that fails after a deletion", (it) => {
  it.effect("does not hide that the deletion ran", () =>
    Effect.gen(function* () {
      const app = yield* deleteAda;

      yield* app.expect(alert).toHaveText(/cannot give a sure answer/u);

      yield* app.expect(Locator.text(/^Louver deleted the key/u)).toExist();
    })
  );
});
