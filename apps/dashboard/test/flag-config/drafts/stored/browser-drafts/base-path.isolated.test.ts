import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as TestHost from "effect/ui/testing/TestHost";

import { AppRoute } from "#dashboard/routes.ts";
import { takeBasePath } from "#dashboard/server/base-path.ts";
import { browserStorage } from "#test/flag-config/browser-storage.ts";
import { storeDraft, storedDrafts } from "#test/flag-config/stored-drafts.ts";
import { browserAt, openTab } from "#test/setup/browser.ts";

const atRoot = "louver:draft:/:jonas:somewhere";
const below = "louver:draft:/tool/:jonas:somewhere";

layer(Layer.merge(browserAt("/"), browserStorage()))(
  "an old draft in a browser with two Louvers",
  (it) => {
    it.effect("goes away only at the sign-in of its own Louver", () =>
      Effect.gen(function* () {
        const old = { changedAt: "1970-01-01T00:00:00.000Z" };

        yield* storeDraft(atRoot, old);

        yield* storeDraft(below, old);

        yield* TestClock.adjust("31 days");

        yield* takeBasePath("/tool");

        yield* openTab(AppRoute.SignIn.href());

        yield* TestHost.settle;

        const left = yield* storedDrafts;

        assert.deepStrictEqual(
          Arr.map(left, ({ key }) => key),
          [atRoot]
        );
      })
    );
  }
);
