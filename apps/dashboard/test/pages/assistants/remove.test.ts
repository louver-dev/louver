import { layer } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "../../setup/away.ts";
import { browserAt, openAssistants } from "../../setup/browser.ts";
import { claudeTwice, releaseToken } from "../../setup/louver/access.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const expiredToken = Struct.assign(releaseToken, {
  expiresAt: DateTime.makeUnsafe("1969-12-01T00:00:00Z").pipe(
    DateTime.toDateUtc,
    Option.some
  ),
});

const button = (name: string) => HtmlLocator.role("button", { name });
const question = (name: string) => HtmlLocator.role("alertdialog", { name });

const connected = browserAt("/assistants", {
  access: { assistants: claudeTwice, tokens: [expiredToken] },
  isSignedIn: true,
});

layer(connected, { buildPerTest: true })("the page of the assistants", (it) => {
  it.effect("disconnects an assistant only after a yes", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const asked = question("Disconnect Claude Code 1?");

      yield* app.click(button("Disconnect: Claude Code 1"));

      yield* app.click(Locator.inside(asked, button("Cancel")));

      yield* app.expect(button("Disconnect: Claude Code 1")).toExist();

      yield* app.click(button("Disconnect: Claude Code 1"));

      yield* app.click(Locator.inside(asked, button("Disconnect")));

      yield* app
        .expect(Locator.text("Claude Code 1 is disconnected."))
        .toExist();

      yield* app.expect(button("Disconnect: Claude Code")).toExist();

      yield* app
        .expect(HtmlLocator.role("heading", { name: "Connected 1" }))
        .toBeFocused();
    })
  );

  it.effect("loads the list again when the answer got lost", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const mood = yield* ServerMood;
      const disconnect = button("Disconnect: Claude Code 1");

      yield* app.click(disconnect);

      yield* Ref.set(mood, "mute");

      yield* app.click(
        Locator.inside(
          question("Disconnect Claude Code 1?"),
          button("Disconnect")
        )
      );

      yield* app.expect(disconnect).toBeAbsent();
    })
  );

  it.effect("marks an expired token, and deletes it after a yes", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const asked = question("Delete “Release script”?");

      yield* app.expect(Locator.text("Expired on Dec 1, 1969")).toExist();

      yield* app.click(button("Delete: Release script"));

      yield* app.click(Locator.inside(asked, button("Delete")));

      const deleted = Locator.text("“Release script” is deleted.");

      yield* app.expect(deleted).toExist();

      yield* visitProfile(app);

      yield* app.expect(Locator.text("No tokens.")).toExist();

      yield* app.expect(deleted).toBeAbsent();
    })
  );

  it.effect("keeps the focus after a late answer to a closed question", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const asked = question("Disconnect Claude Code 1?");
      const next = button("Delete: Release script");
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "late");

      yield* app.click(button("Disconnect: Claude Code 1"));

      yield* app.click(Locator.inside(asked, button("Disconnect")));

      yield* app.click(Locator.inside(asked, button("Cancel")));

      yield* app.focus(next);

      yield* TestClock.adjust("11 seconds");

      yield* app
        .expect(Locator.text("Claude Code 1 is disconnected."))
        .toExist();

      yield* app.expect(next).toBeFocused();
    })
  );

  it.effect.each([
    { mood: "late", news: "Claude Code 1 is disconnected." },
    { mood: "fading", news: "Claude Code 1 may be disconnected anyway." },
  ] as const)(
    "says what became of the assistant during the next question ($mood)",
    ({ mood, news }) =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const server = yield* ServerMood;
        const asked = question("Disconnect Claude Code 1?");
        const next = question("Delete “Release script”?");

        yield* Ref.set(server, mood);

        yield* app.click(button("Disconnect: Claude Code 1"));

        yield* app.click(Locator.inside(asked, button("Disconnect")));

        yield* app.click(Locator.inside(asked, button("Cancel")));

        yield* app.click(button("Delete: Release script"));

        yield* app
          .expect(Locator.inside(next, button("Delete")))
          .toHaveAttribute("aria-disabled", false);

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(Locator.text(news, { exact: false })).toExist();

        yield* app.expect(next).toExist();
      })
  );
});
