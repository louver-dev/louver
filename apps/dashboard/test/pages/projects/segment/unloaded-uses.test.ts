import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { leaveFor, retryWhenWell } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  goBackLater,
  inUseByMany,
  uses,
  usesPart,
} from "#test/setup/pages/uses-part.ts";

const { role } = HtmlLocator;
const { more, search } = usesPart;

const button = (name: string) => role("button", { name });
const link = (name: string) => role("link", { name });

const askedForUses = Effect.gen(function* () {
  const calls = yield* ServerCalls;
  const asked = yield* Ref.get(calls);

  return Arr.filter(asked, (call) => call === "segments.uses");
});

layer(browserAt(uses, inUseByMany), {
  buildPerTest: true,
})("the flags that use a segment and do not load", (it) => {
  it.effect("ends the way back also when they do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const settling = yield* goBackLater(app, "flagless");

      yield* app.expect(button("Try again")).toExist();

      yield* TestClock.adjust("1 second");

      expect(settling.pollUnsafe()).toBeDefined();
    })
  );

  it.effect("keeps the first ones after Back while more do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;
      const server = yield* ServerMood;

      yield* Ref.set(server, "flagless");

      yield* app.click(more);

      yield* app.expect(button("Try again")).toExist();

      yield* leaveFor("/projects/kiosk/audit-log");

      yield* router.back;

      yield* app.expect(link("Flag 50")).toExist();
    })
  );

  it.effect("keeps the first ones while more do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* Ref.set(server, "flagless");

      yield* app.click(more);

      yield* app.expect(link("Flag 50")).toExist();

      yield* app.expect(more).toBeAbsent();

      yield* retryWhenWell(app);

      yield* app.expect(link("Flag 100")).toExist();
    })
  );

  it.effect("asks again only for more of them after a failure", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;
      const calls = yield* ServerCalls;

      yield* Ref.set(server, "flagless");

      yield* app.click(more);

      yield* app.expect(button("Try again")).toExist();

      yield* Ref.set(calls, []);

      yield* retryWhenWell(app);

      yield* app.expect(link("Flag 100")).toExist();

      const asked = yield* askedForUses;

      expect(asked).toHaveLength(1);
    })
  );

  it.effect("asks again only for a search after a failure", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;
      const calls = yield* ServerCalls;

      yield* Ref.set(server, "flagless");

      yield* app.type(search, "flag 120");

      yield* app.expect(button("Try again")).toExist();

      yield* Ref.set(calls, []);

      yield* TestClock.adjust("1500 millis");

      const byItself = yield* askedForUses;

      expect(byItself).toHaveLength(1);

      yield* retryWhenWell(app);

      yield* app.expect(link("Flag 120")).toExist();

      const asked = yield* askedForUses;

      expect(asked).toHaveLength(2);
    })
  );

  it.effect("keeps the search and the ones from before if it fails", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* Ref.set(server, "flagless");

      yield* app.type(search, "flag 120");

      yield* app.expect(button("Try again")).toExist();

      yield* app.expect(link("Flag 1")).toExist();

      yield* app.expect(more).toBeAbsent();

      yield* app.expect(search).toHaveValue("flag 120");

      yield* retryWhenWell(app);

      yield* app.expect(link("Flag 1")).toBeAbsent();

      yield* app.expect(link("Flag 120")).toExist();
    })
  );
});

layer(browserAt(`${uses}&flags=nothing`, inUseByMany))(
  "a link with a search in the flags of a segment that does not get through",
  (it) => {
    it.effect("keeps the search", () =>
      Effect.gen(function* () {
        const server = yield* ServerMood;

        yield* Ref.set(server, "flagless");

        const app = yield* openApp;

        yield* app.expect(button("Try again")).toExist();

        yield* app.expect(search).toHaveValue("nothing");
      })
    );
  }
);
