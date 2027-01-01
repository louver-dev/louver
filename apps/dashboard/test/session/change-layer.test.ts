import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, mira, staging, tom } from "#test/setup/kiosk.ts";
import { claudeTwice, releaseToken } from "#test/setup/louver/access.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { beta } from "#test/setup/louver/segments/known.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { nameNewKey } from "#test/setup/pages/sdk-keys.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

type App = Effect.Success<typeof openApp>;

const inDialog = Locator.inside(role("dialog"));
const inQuestion = Locator.inside(role("alertdialog"));
const projectId = kiosk.id;
const settings = "/projects/kiosk/settings";
const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

const inStaging = { projectId, environmentId: staging.id };

const deleteStaging = asSomebodyElse((louver) =>
  louver["environments.delete"](inStaging)
);

const deleteKeys = asSomebodyElse((louver) =>
  Effect.flatMap(
    louver["sdkKeys.page"]({ ...inStaging, query: "", rows: 50 }),
    (page) =>
      Effect.forEach(
        "rows" in page ? page.rows : [],
        ({ id }) => louver["sdkKeys.delete"]({ ...inStaging, sdkKeyId: id }),
        { concurrency: 1 }
      )
  )
);

const createKey = Effect.fnUntraced(function* (app: App) {
  yield* nameNewKey(app, "Till");

  yield* app.click(button("Create key"));

  yield* app.click(button("Done"));

  yield* app.click(button("Delete: Till"));
});

const deletions = [
  {
    address: `${settings}?view=project`,
    ask: Effect.fnUntraced(function* (app: App) {
      yield* app.click(button("Delete project"));

      yield* app.type(label("Enter kiosk to delete it"), "kiosk");
    }),
    confirm: button("Delete project").pipe(inDialog),
    rival: asSomebodyElse((louver) => louver["projects.delete"]({ projectId })),
    thing: "a project",
  },
  {
    address: settings,
    ask: Effect.fnUntraced(function* (app: App) {
      yield* chooseAction(app, "Staging", "Delete");

      yield* app.type(label("Enter staging to delete it"), "staging");
    }),
    confirm: button("Delete environment"),
    rival: deleteStaging,
    thing: "an environment",
  },
  {
    address: `${settings}?view=sdk-keys&env=staging`,
    ask: createKey,
    confirm: button("Delete"),
    rival: deleteStaging,
    thing: "an SDK key of a deleted environment",
  },
  {
    address: `${settings}?view=sdk-keys&env=staging`,
    ask: createKey,
    confirm: button("Delete"),
    rival: deleteKeys,
    thing: "an SDK key",
  },
  {
    address: `${settings}?view=members`,
    ask: (app: App) => app.click(button("Remove: Mira Baumann")),
    confirm: button("Remove"),
    rival: asSomebodyElse((louver) =>
      louver["members.remove"]({ projectId, userId: mira.id })
    ),
    thing: "the role of a member",
  },
  {
    address: flagPage,
    ask: Effect.fnUntraced(function* (app: App) {
      yield* app.click(button("Delete"));

      yield* app.type(label("Enter flag-1 to delete it"), "flag-1");
    }),
    confirm: button("Delete flag"),
    rival: deleteNewCheckout,
    thing: "a flag",
  },
  {
    address: "/projects/kiosk/segments/beta",
    ask: (app: App) => app.click(button("Delete")),
    confirm: button("Delete segment"),
    rival: asSomebodyElse((louver) =>
      louver["segments.delete"]({ projectId, segmentId: beta.id })
    ),
    thing: "a segment",
  },
  {
    address: "/assistants",
    ask: (app: App) => app.click(button("Delete: Release script")),
    confirm: button("Delete").pipe(inQuestion),
    rival: asSomebodyElse((louver) =>
      louver["accessTokens.delete"]({ accessTokenId: releaseToken.id })
    ),
    thing: "a token",
  },
  {
    address: "/assistants",
    ask: (app: App) => app.click(button("Disconnect: Claude Code 1")),
    confirm: button("Disconnect").pipe(inQuestion),
    rival: asSomebodyElse((louver) =>
      louver["assistants.disconnect"]({ assistantId: claudeTwice[0].id })
    ),
    thing: "an assistant",
  },
  {
    address: "/users",
    ask: Effect.fnUntraced(function* (app: App) {
      yield* app.click(button(`Actions for ${tom.name}`));

      yield* app.click(role("menuitem", { name: "Remove" }));
    }),
    confirm: button("Remove").pipe(inQuestion),
    rival: asSomebodyElse((louver) =>
      louver["users.remove"]({ userId: tom.id })
    ),
    thing: "a user",
  },
];

const loseRace = Effect.fnUntraced(function* (
  app: App,
  { confirm, rival }: Pick<(typeof deletions)[number], "confirm" | "rival">
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "late");

  yield* app.click(confirm);

  yield* Ref.set(mood, "well");

  yield* leaveFor("/profile");

  yield* rival;

  yield* lateAnswer;
});

const start = {
  ...withNewCheckout,
  access: { assistants: claudeTwice, tokens: [releaseToken] },
};

layer(browserAt("/profile", start), { buildPerTest: true })(
  "something that somebody else deleted before the late answer",
  (it) => {
    it.effect.each(deletions)(
      "counts as done for $thing",
      ({ address, ask, ...race }) =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* leaveFor(address);

          yield* ask(app);

          yield* loseRace(app, race);

          yield* app.expect(unsaved).toBeAbsent();
        })
    );
  }
);

layer(
  browserAt(`${settings}?view=members`, {
    isSignedIn: true,
    members: [{ projectId, role: "admin", userId: jonas.id }],
    user: jonas,
  })
)("the own role that somebody else took before the late answer", (it) => {
  it.effect("counts as given up, although the server hides the project", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Remove: Jonas Öztürk"));

      yield* loseRace(app, {
        confirm: button("Leave project"),
        rival: asSomebodyElse((louver) =>
          louver["members.remove"]({ projectId, userId: jonas.id })
        ),
      });

      yield* app.expect(unsaved).toBeAbsent();
    })
  );
});
