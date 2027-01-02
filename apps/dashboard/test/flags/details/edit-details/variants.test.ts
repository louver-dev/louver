import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt } from "#test/setup/browser.ts";
import type { Start } from "#test/setup/louver.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";

const { label } = HtmlLocator;
const { dialog, error, news, save } = detailsForm;

const addVariant = button("Add a variant");
const tooMany = Locator.text("A flag has at most 50 variants.");

const spare = (count: number) =>
  Locator.text(
    `This flag can have at most 58 variants. Remove ${count} before you save.`
  );

const older = Locator.text(
  "A flag has at most 50 variants. This one is older and can keep its 60, but not get more."
);

const plans = (count: number) => ({
  defaultVariants: { off: "plan-1", on: "plan-2" },
  variants: [
    { id: "plan-1", value: 1 },
    ...Arr.makeBy(count - 1, (index) => ({
      id: `plan-${index + 2}`,
      value: index + 2,
    })),
  ] as const,
});

const withVariants = (count: number, start: Start = {}) =>
  browserAt(flagPage, {
    ...withNewCheckout,
    flags: [flagOf(1, plans(count))],
    ...start,
  });

layer(withVariants(49), { buildPerTest: true })(
  "a flag with 49 variants",
  (it) => {
    it.effect("gets one more, and says why it gets no other", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.click(addVariant);

        yield* app.expect(label("Name of variant 50")).toBeFocused();

        yield* app.expect(addVariant).toHaveAttribute("aria-disabled", "true");

        yield* app
          .expect(addVariant)
          .toHaveAttribute("aria-describedby", "variants-limit");

        yield* app.expect(tooMany).toHaveAttribute("id", "variants-limit");

        yield* app.click(addVariant);

        yield* app.expect(label("Name of variant 51")).toBeAbsent();

        yield* app.click(button("Remove variant 50"));

        yield* app.expect(tooMany).toBeAbsent();
      })
    );
  }
);

layer(withVariants(60), { buildPerTest: true })(
  "a flag that already has 60 variants",
  (it) => {
    it.effect("can change, and get another variant for an old one", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* app.expect(older).toExist();

        yield* app.click(button("Remove variant 60"));

        yield* app.expect(older).toBeAbsent();

        yield* app.click(addVariant);

        yield* app.expect(older).toExist();

        yield* app.type(label("Name of variant 60"), "plan-60");

        yield* app.type(label("Value of variant 60"), "7");

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();
      })
    );
  }
);

layer(withVariants(60, { rivalDetails: plans(58) }), { buildPerTest: true })(
  "a flag with 60 variants that somebody else brings down to 58",
  (it) => {
    it.effect("says how many have to go, and saves only then", () =>
      Effect.gen(function* () {
        const app = yield* openDetails;
        const value = label("Value of variant 1");

        yield* app.type(value, "7");

        yield* app.click(save);

        yield* app.expect(news).toExist();

        yield* app.expect(spare(2)).toExist();

        yield* app.click(save);

        yield* app.expect(addVariant).toBeFocused();

        yield* app.expect(error).toBeAbsent();

        yield* app.click(label("On and off"));

        yield* app.click(save);

        yield* app.expect(error).toHaveText(/plan-58/u);

        yield* app.click(label("Own variants"));

        yield* app.click(button("Remove variant 60"));

        yield* app.expect(spare(1)).toExist();

        yield* app.click(button("Remove variant 59"));

        yield* app.expect(spare(1)).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(dialog).toBeAbsent();
      })
    );
  }
);
