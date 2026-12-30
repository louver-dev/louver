import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const page = "/projects/kiosk/segments/beta";
const review = role("dialog", { name: "Save in Production?" });
const search = label("Search keys");

const row = role("button", {
  name: /^Person is person-0, person-1, .*person-7, or 5,99\d more$/u,
});

const inRow = (text: string) =>
  Locator.text(text).pipe(Locator.inside(role("listitem")));

const removeButtons = role("button", { name: /^Remove person-\d+$/u });
const people = Arr.makeBy(6000, (index) => `person-${index}`);

const openRow = Effect.tap(openApp, (app) => app.click(row));

layer(browserAt(page, { ...withNewCheckout, segmentKeys: people }), {
  buildPerTest: true,
})("a row with thousands of keys", (it) => {
  it.effect("shows a hundred of them, and then a hundred more", () =>
    Effect.gen(function* () {
      const app = yield* openRow;

      yield* app.expect(removeButtons).toHaveCount(100);

      yield* app.expect(inRow("100 of 6,000 keys")).toExist();

      yield* app.click(button("Show more keys"));

      yield* app.expect(removeButtons).toHaveCount(200);

      yield* app.expect(button("Remove person-100")).toBeFocused();
    })
  );

  it.effect("finds a key, and leads back to the search without it", () =>
    Effect.gen(function* () {
      const app = yield* openRow;

      yield* app.type(search, " PERSON-5998 ");

      yield* app.expect(removeButtons).toHaveCount(1);

      yield* app.expect(inRow("1 key found")).toExist();

      yield* app.click(button("Remove person-5998"));

      yield* app.expect(inRow("No key found")).toExist();

      yield* app.expect(search).toBeFocused();

      yield* app.click(button("Clear the search"));

      yield* app.expect(inRow("100 of 5,999 keys")).toExist();

      yield* app.expect(search).toBeFocused();
    })
  );

  it.effect("shows the key first that is the same as the search", () =>
    Effect.gen(function* () {
      const app = yield* openRow;

      yield* app.type(search, "person-59");

      yield* app.click(button("Remove person-59"));

      yield* app.expect(button("Remove person-590")).toBeFocused();
    })
  );

  it.effect("keeps its search when its first key goes away", () =>
    Effect.gen(function* () {
      const app = yield* openRow;

      yield* app.type(search, "person-0");

      yield* app.click(button("Remove person-0"));

      yield* app.expect(search).toHaveValue("person-0");
    })
  );

  it.effect("takes thousands more, and the review names a few", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Add keys"));

      yield* app.type(
        label("Keys"),
        Arr.join(
          Arr.makeBy(3000, (index) => `guest-${index}`),
          "\n"
        )
      );

      yield* app.submit(label("Keys"));

      yield* app.click(button("Review change"));

      yield* app
        .expect(
          Locator.text(/^guest-0, .*guest-7, and 2,992 more: In it$/u).pipe(
            Locator.inside(review)
          )
        )
        .toExist();
    })
  );
});
