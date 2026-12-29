import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { addKeys, browserAt, openApp, saveDraft } from "../../setup/browser.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { browserStorage } from "../browser-storage.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const review = button("Review change");
const flagSwitch = role("switch", { name: "The flag is on" });
const ann = button("Person is ann");

type Tab = Effect.Success<typeof openApp>;

const removeAnn = Effect.fnUntraced(function* (tab: Tab) {
  yield* tab.click(ann);

  yield* tab.click(button("Remove ann"));
});

const twoTabs = Effect.all(
  { other: openApp, saving: openApp },
  { concurrency: 1 }
);

const saveSlowly = Effect.fnUntraced(function* (tab: Tab) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "behind");

  yield* saveDraft(tab);
});

const tabsAt = (url: string) =>
  Layer.mergeAll(browserAt(url, withNewCheckout), browserStorage());

layer(tabsAt(flagPage), { buildPerTest: true })(
  "a flag that one of two tabs still saves",
  (it) => {
    it.effect("is the saved one in both, also for the next change", () =>
      Effect.gen(function* () {
        const { other, saving } = yield* twoTabs;

        yield* saving.click(flagSwitch);

        yield* saveSlowly(saving);

        yield* other.expect(review).toBeAbsent();

        yield* saving
          .expect(flagSwitch)
          .toHaveAttribute("aria-checked", "false");

        yield* removeAnn(saving);

        yield* lateAnswer;

        yield* saveDraft(saving);

        yield* lateAnswer;

        yield* other.expect(ann).toBeAbsent();

        yield* other
          .expect(flagSwitch)
          .toHaveAttribute("aria-checked", "false");
      })
    );

    it.effect("has the next change of the other tab in both", () =>
      Effect.gen(function* () {
        const { other, saving } = yield* twoTabs;

        yield* saving.click(flagSwitch);

        yield* saveSlowly(saving);

        yield* removeAnn(other);

        yield* saving.expect(ann).toBeAbsent();

        yield* saving
          .expect(flagSwitch)
          .toHaveAttribute("aria-checked", "false");
      })
    );
  }
);

layer(tabsAt("/projects/kiosk/segments/beta"), { buildPerTest: true })(
  "a segment that one of two tabs still saves",
  (it) => {
    it.effect("has the saved members in both, also for the next change", () =>
      Effect.gen(function* () {
        const { other, saving } = yield* twoTabs;

        yield* addKeys(saving, "ann");

        yield* saveSlowly(saving);

        yield* other.expect(review).toBeAbsent();

        yield* saving.expect(button("Person is ben or ann")).toExist();

        yield* addKeys(saving, "cem");

        yield* lateAnswer;

        yield* saveDraft(saving);

        yield* lateAnswer;

        yield* other
          .expect(role("button", { name: /^Person is ben.*ann.*cem$/u }))
          .toExist();
      })
    );
  }
);
