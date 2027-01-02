import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";
import { describe } from "vite-plus/test";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { lists } from "#test/setup/pages/long-list.ts";
import type { ListStory } from "#test/setup/pages/long-list.ts";

const { label, role } = HtmlLocator;

type App = Effect.Success<typeof openApp>;

const removalIn = (
  { address, search, withRows }: ListStory,
  {
    confirm,
    openers,
  }: {
    readonly confirm: string;
    readonly openers: Arr.NonEmptyReadonlyArray<Locator.Locator>;
  }
) => ({
  ask: (app: App) =>
    Effect.forEach(openers, (opener) => app.click(opener), {
      concurrency: 1,
      discard: true,
    }),
  confirm: button(confirm),
  elsewhere: role("searchbox", { name: search }),
  opener: Arr.headNonEmpty(openers),
  start: withRows(12),
  address,
});

const removals = {
  assistants: removalIn(lists.assistants, {
    confirm: "Disconnect",
    openers: [button("Disconnect: Assistant 3")],
  }),
  attributes: removalIn(lists.attributes, {
    confirm: "Delete",
    openers: [button("Delete: plan-3 (user)")],
  }),
  environments: {
    address: "/projects/kiosk/settings",
    ask: Effect.fnUntraced(function* (app: App) {
      yield* chooseAction(app, "Staging", "Delete");

      yield* app.type(label("Enter staging to delete it"), "staging");
    }),
    confirm: button("Delete environment"),
    elsewhere: button("New environment"),
    opener: button("Actions for Staging"),
    start: { isSignedIn: true },
  },
  members: removalIn(lists.members, {
    confirm: "Remove",
    openers: [button("Remove: Person 3")],
  }),
  sdkKeys: removalIn(lists.sdkKeys, {
    confirm: "Delete",
    openers: [button("Delete: App 3")],
  }),
  tokens: removalIn(lists.tokens, {
    confirm: "Delete",
    openers: [button("Delete: Token 3")],
  }),
  users: removalIn(lists.users, {
    confirm: "Remove",
    openers: [
      button("Actions for Person 3"),
      role("menuitem", { name: "Remove" }),
    ],
  }),
};

describe.each(Record.toEntries(removals))(
  "the list of %s",
  (_, { address, ask, confirm, elsewhere, opener, start }) => {
    layer(browserAt(address, start))(
      "a late answer to a closed question",
      (it) => {
        it.effect("does not take the focus from another place", () =>
          Effect.gen(function* () {
            const app = yield* openApp;

            yield* ask(app);

            yield* closeEarly(app, confirm);

            yield* app.focus(elsewhere);

            yield* lateAnswer;

            yield* app.expect(opener).toBeAbsent();

            yield* app.expect(elsewhere).toBeFocused();
          })
        );
      }
    );
  }
);

describe.each([
  {
    add: "New attribute",
    address: "/projects/kiosk/settings?view=attributes",
    none: /^No app has described/u,
  },
  {
    add: "New SDK key",
    address: "/projects/kiosk/settings?view=sdk-keys",
    none: /^Your app needs a key/u,
  },
])("a list with the button “$add”", ({ add, address, none }) => {
  layer(
    browserAt("/projects/kiosk/settings?view=members", { isSignedIn: true })
  )("that loads", (it) => {
    it.effect("does not say that it has nothing, and adds nothing yet", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* leaveFor(address);

        yield* app.expect(Locator.text("Loading")).toExist();

        yield* app.expect(Locator.text(none)).toBeAbsent();

        yield* app.expect(button(add)).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* lateAnswer;

        yield* app.expect(Locator.text(none)).toExist();

        yield* app.expect(button(add)).toExist();
      })
    );
  });
});
