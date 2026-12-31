import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { retryWhenWell, returnMuchLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk, production, staging } from "#test/setup/kiosk.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  describeNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const heading = (name: string) => role("heading", { name });
const page = "/projects/kiosk/segments/beta";
const question = role("alertdialog");
const asked = heading("Delete Beta testers?");
const stillInUse = heading("Beta testers is still in use");
const confirm = button("Delete segment");

const flag = role("link", { name: "New checkout" }).pipe(
  Locator.inside(question)
);

const failed = Locator.text(/could not load which flags/u);
const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);
const unused = Locator.text(/No flag uses it/u);

const usesIn = ({ id }: typeof staging) => [
  { environmentId: id, flagId: flagOf(1).id },
];

const expectBlocked = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.expect(asked).toExist();

  yield* app.expect(confirm).toHaveAttribute("aria-disabled", "true");

  yield* app.expect(unused).toBeAbsent();

  yield* app.expect(flag).toBeAbsent();
});

const expectOffered = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.expect(asked).toExist();

  yield* app.expect(confirm).toHaveAttribute("aria-disabled", false);

  yield* app
    .expect(question)
    .toHaveText(/^(?!.*No flag uses it.*No flag uses it).*No flag uses it/u);
});

layer(browserAt(page, { ...withNewCheckout, newUses: usesIn(staging) }))(
  "a segment that a flag started to use a moment ago",
  (it) => {
    it.effect("stays, and the dialog leads to the flag", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* app.click(confirm);

        yield* app.expect(stillInUse).toExist();

        yield* app
          .expect(flag)
          .toHaveAttribute("href", "/projects/kiosk/flags/flag-1?env=staging");

        yield* app.expect(confirm).toBeAbsent();
      })
    );
  }
);

layer(browserAt(page, { ...withNewCheckout, newUses: usesIn(staging) }), {
  buildPerTest: true,
})(
  "a segment whose question a person asks again after a refused delete",
  (it) => {
    it.effect("is not gone, as the tab says after the question closed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* closeEarly(app, confirm);

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* app.click(button("Delete"));

        yield* app.expect(stillInUse).toExist();
      })
    );

    it.effect("is not gone, as the tab says after the request got lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* closeEarly(app, confirm, { isLost: true });

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();
      })
    );

    it.effect("can not go before a newer answer is there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(button("Delete"));

        yield* Ref.set(mood, "late");

        yield* app.click(confirm);

        yield* TestClock.adjust("10 seconds");

        yield* app.click(button("Cancel"));

        yield* app.click(button("Delete"));

        yield* expectBlocked(app);

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(stillInUse).toExist();
      })
    );
  }
);

const stillUsed = Ref.makeUnsafe<Uses>([]);

layer(
  browserAt(page, {
    ...withNewCheckout,
    newUses: usesIn(staging),
    usesNow: stillUsed,
  })
)("a segment that no flag uses any more after a refused delete", (it) => {
  it.effect("can go once the page knows that", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(button("Delete"));

      yield* Ref.set(mood, "late");

      yield* app.click(confirm);

      yield* TestClock.adjust("10 seconds");

      yield* expectBlocked(app);

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(stillInUse).toExist();

      yield* Ref.set(mood, "well");

      yield* Ref.set(stillUsed, []);

      yield* describeNewCheckout("Does not use the segment any more.");

      yield* TestClock.adjust("10 seconds");

      yield* expectOffered(app);

      yield* Ref.set(mood, "late");

      yield* Effect.addFinalizer(() => TestClock.adjust("11 seconds"));

      yield* Effect.forkScoped(createNightCheckout);

      yield* TestClock.adjust("15 seconds");

      yield* expectOffered(app);
    })
  );
});

layer(browserAt(page, { ...withNewCheckout, segmentUses: usesIn(production) }))(
  "the open question of a segment in a project that others change",
  (it) => {
    it.effect("keeps its flags and the focus on them", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(button("Delete"));

        yield* app.focus(flag);

        yield* createNightCheckout;

        yield* Ref.set(mood, "late");

        yield* Effect.addFinalizer(() => TestClock.adjust("11 seconds"));

        yield* describeNewCheckout("Changed after that.").pipe(
          Effect.forkScoped
        );

        yield* TestClock.adjust("15 seconds");

        yield* app.expect(stillInUse).toExist();

        yield* app.expect(flag).toBeFocused();
      })
    );
  }
);

const dropped = Ref.makeUnsafe<Uses>(usesIn(production));

layer(browserAt(`${page}?view=uses`, { ...withNewCheckout, usesNow: dropped }))(
  "a segment that its last flag stops to use",
  (it) => {
    it.effect(
      "loses the flag in the list, and the open question offers it",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(role("link", { name: "New checkout" })).toExist();

          yield* app.click(button("Delete"));

          yield* app.expect(stillInUse).toExist();

          yield* Ref.set(dropped, []);

          yield* describeNewCheckout("Does not use the segment any more.");

          yield* expectOffered(app);

          yield* app
            .expect(role("link", { name: "New checkout" }))
            .toBeAbsent();

          yield* app.expect(role("link", { name: "Used by 0" })).toExist();
        })
    );
  }
);

layer(browserAt(page, withNewCheckout))(
  "a segment that no flag uses, in a project that changes all the time",
  (it) => {
    it.effect("can go while a newer answer is on its way", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(button("Delete"));

        yield* expectOffered(app);

        yield* createNightCheckout;

        yield* Ref.set(mood, "late");

        yield* Effect.addFinalizer(() => TestClock.adjust("11 seconds"));

        yield* describeNewCheckout("Changed after that.").pipe(
          Effect.forkScoped
        );

        yield* TestClock.adjust("15 seconds");

        yield* expectOffered(app);
      })
    );
  }
);

const started = Ref.makeUnsafe<Uses>([]);

layer(browserAt(page, { ...withNewCheckout, usesNow: started }))(
  "a segment that a flag starts to use while the question is open",
  (it) => {
    it.effect("can not go before the question knows the flag", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(button("Delete"));

        yield* expectOffered(app);

        yield* Ref.set(mood, "pondering");

        yield* Ref.set(started, usesIn(production));

        yield* describeNewCheckout("Uses the segment now.");

        yield* app.expect(role("link", { name: "Used by 1" })).toExist();

        yield* expectBlocked(app);

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(stillInUse).toExist();
      })
    );
  }
);

const unsure = Ref.makeUnsafe<Uses>(usesIn(production));

layer(browserAt(page, { ...withNewCheckout, usesNow: unsure }))(
  "a segment whose newest flags do not load",
  (it) => {
    it.effect("can go only after they are there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(button("Delete"));

        yield* app.expect(stillInUse).toExist();

        yield* Ref.set(unsure, []);

        yield* Ref.set(mood, "flagless");

        yield* describeNewCheckout("Does not use the segment any more.");

        yield* app.expect(failed).toExist();

        yield* expectBlocked(app);

        yield* retryWhenWell(app);

        yield* expectOffered(app);

        yield* Ref.set(mood, "flagless");

        yield* Ref.set(unsure, usesIn(production));

        yield* createNightCheckout;

        yield* app.expect(failed).toExist();

        yield* expectBlocked(app);
      })
    );
  }
);

layer(browserAt(page, { ...withNewCheckout, projects: [kiosk, bakery] }))(
  "a segment on a page without a live connection",
  (it) => {
    it.effect("can go when the server says that no flag uses it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* returnMuchLater(app, "deaf");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(Locator.text(/connecting again/iu)).toExist();

        yield* app.click(button("Delete"));

        yield* expectOffered(app);
      })
    );
  }
);
