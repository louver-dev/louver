import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, returnLater } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading, link, menuItem } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const members = "/projects/kiosk/settings?view=members";

const readOnly = Locator.text(/^You can only read these settings\./u);

const ownerWithRole = {
  isSignedIn: true,
  members: [{ projectId: kiosk.id, role: "viewer" as const, userId: lena.id }],
  people: [Struct.assign(jonas, { owner: true }), lena],
};

layer(browserAt(members, ownerWithRole))(
  "an owner who is a viewer in a project",
  (it) => {
    it.effect("can only read its settings after giving up the own rights", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(button("Add member")).toExist();

        yield* leaveFor("/users");

        yield* app.click(button("Actions for Lena Hofmann"));

        yield* app.click(menuItem("Take owner rights away"));

        yield* app.click(
          Locator.inside(
            HtmlLocator.role("alertdialog"),
            button("Take owner rights away")
          )
        );

        yield* leaveFor(members);

        yield* app.expect(heading("Members 2")).toExist();

        yield* app.expect(button("Add member")).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/profile", ownerWithRole))(
  "an owner whose rights somebody else takes away",
  (it) => {
    it.effect("can only read the settings when they come back to the tab", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(heading("Profile")).toExist();

        yield* TestClock.adjust("50 seconds");

        yield* leaveFor(members);

        yield* app.expect(button("Add member")).toExist();

        yield* asSomebodyElse((louver) =>
          louver["users.setOwner"]({ owner: false, userId: lena.id })
        );

        yield* TestClock.adjust("20 seconds");

        yield* comeBack;

        yield* app.expect(readOnly).toExist();
      })
    );
  }
);

describe.each(["environments", "sdk-keys", "members", "project"])(
  "an owner who loses the rights at the %s",
  (view) => {
    layer(browserAt(`/projects/kiosk/settings?view=${view}`, ownerWithRole))(
      (it) => {
        it.effect("stays where they are, and cannot add anything", () =>
          Effect.gen(function* () {
            const app = yield* openApp;
            const place = link("Members");

            yield* app.focus(place);

            yield* asSomebodyElse((louver) =>
              louver["users.setOwner"]({ owner: false, userId: lena.id })
            );

            yield* returnLater;

            yield* app.expect(readOnly).toExist();

            yield* app.expect(button(/^(?:Add|New) /u)).toBeAbsent();

            yield* app.expect(place).toBeFocused();
          })
        );
      }
    );
  }
);

const viewer = browserAt("/projects/kiosk/settings", {
  isSignedIn: true,
  members: [{ projectId: kiosk.id, role: "viewer", userId: jonas.id }],
  user: jonas,
});

layer(viewer)("a viewer whose role does not load again", (it) => {
  it.effect("can still only read the settings", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.expect(readOnly).toExist();

      yield* Ref.set(mood, "roleless");

      yield* returnLater;

      yield* app.expect(readOnly).toExist();
    })
  );
});

const owner = browserAt("/projects/kiosk/settings", { isSignedIn: true });

layer(owner)("an owner whose role does not load", (it) => {
  it.effect("can still change the settings", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "roleless");

      const app = yield* openApp;

      yield* app.expect(heading("Settings")).toExist();

      yield* app.expect(readOnly).toBeAbsent();
    })
  );
});
