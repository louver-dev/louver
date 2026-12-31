import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const { open } = detailsForm;
const tags = label("Tags");

const mostTags = 20;

const manyTagged = Arr.makeBy(6, (flag) =>
  flagOf(flag + 2, {
    tags: Arr.makeBy(mostTags, (tag) => `tag-${flag}-${tag}`),
  })
);

const { environments: _, ...tagged } = flagOf(3, { tags: ["special"] });

const searchSpecial = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(open);

  yield* app.type(tags, "spec");
});

layer(
  browserAt(flagPage, {
    ...withNewCheckout,
    flags: [
      ...(withNewCheckout.flags ?? []),
      flagOf(2, { tags: ["übersicht", "check-out"] }),
    ],
  })
)("the tags of the project", (it) => {
  it.effect.each([
    { tag: "übersicht", typed: "uber" },
    { tag: "check-out", typed: "check out" },
  ])("have $tag for $typed", ({ tag, typed }) =>
    Effect.gen(function* () {
      const app = yield* openDetails;

      yield* app.type(tags, typed);

      yield* app.expect(role("button", { name: tag })).toExist();
    })
  );
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the tags of other flags",
  (it) => {
    it.effect("are there soon after the server is back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* asSomebodyElse((louver) => louver["flags.create"](tagged));

        yield* TestHost.settle;

        yield* Ref.set(mood, "gone");

        yield* app.click(open);

        yield* TestClock.adjust("1 second");

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.type(tags, "spec");

        yield* app.expect(role("button", { name: "special" })).toExist();
      })
    );

    it.effect("are new each time that the form opens", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.click(role("button", { name: "Cancel" }));

        yield* leaveFor("/profile");

        yield* TestClock.adjust("15 seconds");

        yield* asSomebodyElse((louver) => louver["flags.create"](tagged));

        yield* leaveFor(`/projects/kiosk/flags/${tagged.key}`);

        yield* searchSpecial(app);

        yield* app.expect(role("button", { name: "special" })).toExist();
      })
    );

    it.effect("are new while the form is open", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* asSomebodyElse((louver) => louver["flags.create"](tagged));

        yield* TestHost.settle;

        yield* app.type(tags, "spec");

        yield* app.expect(role("button", { name: "special" })).toExist();
      })
    );

    it.effect("are new when the form opens again during its save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("11 seconds"));

        yield* app.click(open);

        yield* app.type(detailsForm.name, "Checkout v2");

        yield* asSomebodyElse((louver) => louver["flags.create"](tagged));

        yield* Ref.set(mood, "late");

        yield* app.click(detailsForm.save);

        yield* app.click(role("button", { name: "Cancel" }));

        yield* Ref.set(mood, "well");

        yield* searchSpecial(app);

        yield* app.expect(role("button", { name: "special" })).toExist();
      })
    );
  }
);

layer(
  browserAt(flagPage, {
    ...withNewCheckout,
    flags: [...(withNewCheckout.flags ?? []), ...manyTagged],
  })
)("the tags of a project with many", (it) => {
  it.effect("are all found by what the person types", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;

      yield* app.type(tags, "shop, 5-19");

      yield* app.click(role("button", { name: "tag-5-19" }));

      yield* app.expect(tags).toHaveValue("shop, tag-5-19");
    })
  );
});
