import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { field, save } from "#test/assistants/limits-choice.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { tokenOf, withAccess } from "#test/setup/louver/access.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { expectEnd, lists } from "#test/setup/pages/long-list.ts";

const { role } = HtmlLocator;
const { assistants, tokens } = lists;

const searchFor = ({ search }: { readonly search: string }) =>
  role("searchbox", { name: search });

const timesAsked = ServerCalls.pipe(
  Effect.flatMap(Ref.get),
  Effect.map((calls) =>
    Arr.map(
      [assistants, tokens],
      (list) => Arr.filter(calls, (call) => call === list.call).length
    )
  )
);

const createToken = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button("Create token"));

  yield* app.type(
    HtmlLocator.label("Name", { exact: false }),
    "Nightly report"
  );

  yield* app.click(button("Create token").pipe(Locator.inside(role("dialog"))));

  yield* app.expect(HtmlLocator.label("Token")).toExist();

  yield* app.click(button("Done"));
});

const bothLong = withAccess({ assistants: 120, tokens: 120 });

layer(browserAt("/assistants", bothLong), { buildPerTest: true })(
  "a long list of assistants above a long list of tokens",
  (it) => {
    it.effect("gets more rows without the other one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button(tokens.more.en));

        yield* app.expect(tokens.row(51)).toBeFocused();

        yield* expectEnd(app, tokens.row, 100);

        yield* expectEnd(app, assistants.row, 50);
      })
    );

    it.effect("has a search of its own", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.type(searchFor(assistants), assistants.query);

        yield* app.type(searchFor(tokens), tokens.query);

        yield* app.expect(tokens.row(117)).toExist();

        yield* app.expect(assistants.row(117)).toExist();

        expect(router.location().url).toBe(
          "/assistants?assistants=ASSISTANT+117&tokens=TOKEN+117"
        );

        yield* app.click(
          button("Clear the search").pipe(
            Locator.inside(role("search", { name: tokens.search }))
          )
        );

        yield* app.expect(searchFor(tokens)).toBeFocused();

        yield* app.expect(tokens.row(3)).toExist();

        yield* app.expect(assistants.row(3)).toBeAbsent();
      })
    );

    it.effect("says that a new token is there when it is not in the rows", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createToken(app);

        yield* app
          .expect(Locator.text("“Nightly report” is created. It ends in Zm4Q."))
          .toExist();

        yield* app.type(searchFor(tokens), "token 117");

        yield* app.expect(button("Delete: Token 117")).toExist();

        yield* app.expect(Locator.text(/is created/u)).toBeAbsent();

        yield* app.type(searchFor(tokens), "nightly");

        yield* app.expect(button("Delete: Nightly report")).toExist();
      })
    );
  }
);

layer(
  browserAt("/assistants?assistants=assistant+117&tokens=token+117", bothLong),
  { buildPerTest: true }
)("a row that only a search finds", (it) => {
  it.effect("can be deleted", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Delete: Token 117"));

      yield* app.click(
        button("Delete").pipe(Locator.inside(role("alertdialog")))
      );

      yield* app.expect(Locator.text("“Token 117” is deleted.")).toExist();

      yield* app.expect(heading("No token found")).toExist();

      yield* app.expect(heading("Personal tokens 119")).toBeFocused();
    })
  );

  it.effect("can get other limits", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(
        button("Change what Assistant 117 can do: Read and change")
      );

      yield* app.change(field("Read only"), { checked: true });

      yield* app.click(save);

      const changed = button("Change what Assistant 117 can do: Read only");

      yield* app.expect(changed).toExist();
    })
  );
});

layer(browserAt("/assistants", withAccess({ assistants: 3, tokens: 3 })), {
  buildPerTest: true,
})("short lists of assistants and tokens", (it) => {
  it.effect("load once, and once more after a new token", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const first = yield* timesAsked;

      expect(first).toStrictEqual([1, 1]);

      yield* createToken(app);

      yield* app.expect(button("Delete: Nightly report")).toExist();

      const all = yield* timesAsked;

      expect(all).toStrictEqual([2, 2]);
    })
  );

  it.effect("crash without each other", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "strange");

      const app = yield* openApp;

      yield* app.expect(button("Try again")).toExist();

      yield* app.expect(assistants.row(1)).toBeAbsent();

      yield* expectEnd(app, tokens.row, 3);
    })
  );
});

const expiring = Struct.assign(tokenOf(1), {
  expiresAt: DateTime.makeUnsafe("1970-01-01T00:00:05Z").pipe(
    DateTime.toDateUtc,
    Option.some
  ),
});

const withExpiring = browserAt("/assistants", {
  access: {
    tokens: [expiring, ...Arr.makeBy(10, (index) => tokenOf(index + 2))],
  },
  isSignedIn: true,
});

layer(withExpiring, { buildPerTest: true })("an expired token", (it) => {
  it.effect("stays expired while a search waits for the server", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const expired = Locator.text("Expired on Jan 1, 1970");

      yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

      yield* TestClock.adjust("20 seconds");

      const app = yield* openApp;

      yield* app.expect(expired).toExist();

      yield* Ref.set(mood, "late");

      yield* app.type(searchFor(tokens), "token 1");

      yield* app.expect(button("Delete: Token 2")).toExist();

      yield* app.expect(expired).toExist();
    })
  );
});
