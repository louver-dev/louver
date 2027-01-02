import { layer } from "@effect/vitest";
import { flagOf, serves } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import type { Start } from "#test/setup/louver.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  flagPage,
  goToHistory,
  saveNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { label, role } = HtmlLocator;

layer(browserAt(flagPage, withNewCheckout))("the history of a flag", (it) => {
  it.effect("loads when the person tries again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const tryAgain = role("button", { name: "Try again" });

      yield* Ref.set(mood, "gone");

      yield* goToHistory;

      yield* app.expect(tryAgain).toExist();

      yield* Ref.set(mood, "well");

      yield* app.click(tryAgain);

      yield* app.expect(role("region", { name: "History" })).toExist();
    })
  );
});

const versions = savedByJonas(Arr.makeBy(25, () => untouched));

const withLongHistory: Start = {
  ...withNewCheckout,
  flags: [flagOf(1, { environments: [serves({ revision: versions.length })] })],
  revisions: versions,
};

const longHistory = browserAt(`${flagPage}?view=history`, withLongHistory);

const linkedTo = (revision: string) =>
  browserAt(
    `${flagPage}?env=production&view=history&revision=${revision}`,
    withLongHistory
  );

const version = (revision: number) =>
  role("heading", { name: `Version ${revision}` });

layer(longHistory, { buildPerTest: true })("a long history", (it) => {
  it.effect("leads on to the older versions when the button goes away", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const showOlder = role("button", { name: "Show older ones" });

      yield* app.expect(showOlder).toExist();

      yield* app.click(showOlder);

      yield* app.expect(showOlder).toBeAbsent();

      yield* app.expect(role("heading", { name: "Version 6" })).toBeFocused();
    })
  );

  it.effect("leaves the focus where the person types in the meantime", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const showOlder = role("button", { name: "Show older ones" });
      const person = label("Person");
      const mood = yield* ServerMood;

      yield* app.expect(showOlder).toExist();

      yield* Ref.set(mood, "late");

      yield* app.click(showOlder);

      yield* app.focus(person);

      yield* app.type(person, "ann");

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(showOlder).toBeAbsent();

      yield* app.expect(person).toBeFocused();
    })
  );
});

layer(linkedTo("12"), { buildPerTest: true })(
  "a link to one version of a flag",
  (it) => {
    it.effect("begins at the version, and the older ones follow", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(version(13)).toBeAbsent();

        yield* app.expect(version(1)).toExist();

        yield* app
          .expect(role("link", { name: "Version 12" }))
          .toHaveAttribute("aria-current", "true");
      })
    );

    it.effect("stays there when somebody saves another version", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(version(12)).toExist();

        yield* saveNewCheckout({ ...untouched, on: true }, versions.length);

        yield* app.expect(role("link", { name: "History 26" })).toExist();

        yield* app.expect(version(12)).toExist();

        yield* app.expect(version(13)).toBeAbsent();
      })
    );

    it.effect(
      "shows the whole history without the number, and Back leads here again",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* goToHistory;

          yield* app.expect(version(25)).toExist();

          yield* router.back;

          yield* app.expect(version(25)).toBeAbsent();

          yield* app.expect(version(12)).toExist();
        })
    );

    it.effect(
      "forgets the number in another environment and another part",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app
            .expect(role("link", { name: /^Staging/u }))
            .toHaveAttribute("href", `${flagPage}?env=staging&view=history`);

          yield* app
            .expect(role("link", { name: "Rules" }))
            .toHaveAttribute("href", `${flagPage}?env=production`);

          yield* app
            .expect(role("link", { name: "History 25" }))
            .toHaveAttribute("href", `${flagPage}?env=production&view=history`);
        })
    );
  }
);

layer(linkedTo("1"))("a link to the first version of a flag", (it) => {
  it.effect("shows only that one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(version(1)).toExist();

      yield* app.expect(version(2)).toBeAbsent();

      yield* app
        .expect(role("button", { name: "Show older ones" }))
        .toBeAbsent();
    })
  );
});

layer(linkedTo("26"))(
  "a link to a version of a flag that does not exist",
  (it) => {
    it.effect(
      "says so, leads to the newest one, and shows it once it is saved",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          const missing = role("heading", {
            name: "Version 26 does not exist",
          });

          yield* app.expect(missing).toExist();

          yield* app
            .expect(role("link", { name: "Show the whole history" }))
            .toHaveAttribute("href", `${flagPage}?env=production&view=history`);

          yield* saveNewCheckout({ ...untouched, on: true }, versions.length);

          yield* app.expect(version(26)).toExist();

          yield* app.expect(missing).toBeAbsent();
        })
    );
  }
);

layer(linkedTo("twelve"))("a link to a version that is no number", (it) => {
  it.effect("shows the whole history", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(version(25)).toExist();
    })
  );
});

const withDeletedKey = Arr.map(
  savedByJonas(Arr.makeBy(4, () => untouched)),
  (saved) => ({
    ...saved,
    keyDeletedAt: saved.revision === 2 ? saved.createdAt : null,
  })
);

layer(
  browserAt(`${flagPage}?view=history`, {
    ...withLongHistory,
    revisions: withDeletedKey,
  })
)("versions of a flag after somebody deleted a key", (it) => {
  it.effect("say which one had the key, and which one took it out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* Effect.forEach(
        [
          [4, "Saved without a change"],
          [3, "Took out a key that is deleted now"],
          [2, "A key was deleted from this version on Feb 1, 2026."],
        ] as const,
        ([revision, note]) =>
          app
            .expect(
              Locator.and(
                Locator.tag("li"),
                Locator.text(new RegExp(`^Version ${revision}.*${note}`, "u"))
              )
            )
            .toExist(),
        { concurrency: 1, discard: true }
      );
    })
  );
});
