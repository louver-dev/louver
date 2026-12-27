import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, comeBack, openApp } from "../../setup/browser.ts";
import { jonas, kiosk } from "../../setup/kiosk.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { asSomebodyElse } from "../../setup/segment-config.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings";
const button = (name: string) => role("button", { name });
const inDialog = Locator.inside(role("dialog"));
const row = (name: string) => role("row", { name: new RegExp(name, "u") });

const adminsOnly = role("switch", {
  name: "Only admins change flags and segments in Production",
});

const openMenuItem = (name: string) =>
  Effect.gen(function* () {
    const app = yield* openApp;

    yield* app.click(button("Actions for Staging"));

    yield* app.click(role("menuitem", { name }));

    return app;
  });

const deletesLikeSomebodyElse = (name: string) =>
  asSomebodyElse((client) => {
    const ref = { projectId: kiosk.id };

    return client["environments.list"](ref).pipe(
      Effect.flatMap((known) =>
        Effect.fromOption(Arr.findFirst(known, (one) => one.name === name))
      ),
      Effect.flatMap(({ id }) =>
        client["environments.delete"]({ ...ref, environmentId: id })
      )
    );
  });

const canaryAfter = Effect.fnUntraced(function* (name: string) {
  const app = yield* openApp;

  yield* app.click(button("New environment"));

  yield* app.type(label("Name"), name);

  yield* closeEarly(app, button("Create environment"));

  yield* app.click(button("New environment"));

  yield* app.type(label("Name"), "Canary");

  yield* lateAnswer;

  yield* app.expect(label("Name")).toHaveValue("Canary");

  return app;
});

layer(browserAt(url, { environmentsAre: "missing", isSignedIn: true }))(
  "a project without an environment",
  (it) => {
    it.effect("gets its first one, and leads to the flags", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("New environment"));

        yield* app.type(label("Name"), "Live shop");

        yield* app.click(button("Create environment"));

        yield* app.expect(row("Live shop")).toHaveText(/live-shop/u);

        yield* app
          .expect(Locator.text(/^“Live shop” is ready\./u))
          .toBeFocused();

        yield* app
          .expect(role("link", { name: "Go to the flags" }))
          .toHaveAttribute("href", "/projects/kiosk/flags?env=live-shop");
      })
    );
  }
);

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "the environments of a project",
  (it) => {
    it.effect(
      "refuse a key that is taken, and keep the form until it is cancelled",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(button("New environment"));

          yield* app.type(label("Name"), "Staging");

          yield* app.click(button("Create environment"));

          yield* app
            .expect(
              Locator.text(
                "Another environment of this project already has this key."
              )
            )
            .toExist();

          yield* app.expect(label("Name")).toHaveValue("Staging");

          yield* app.click(button("Cancel"));

          yield* app.click(button("New environment"));

          yield* app.expect(label("Name")).toHaveValue("");
        })
    );

    it.effect("refuse a name that is taken, at the field", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const taken =
          "Another environment of this project already has this name.";

        yield* app.click(button("New environment"));

        yield* app.type(label("Name"), "Staging");

        yield* app.type(label("Key"), "second-staging");

        yield* app.click(button("Create environment"));

        yield* app.expect(Locator.text(taken)).toExist();

        yield* app.type(label("Name"), "Canary");

        yield* app.click(button("Create environment"));

        yield* app.expect(row("Canary")).toHaveText(/second-staging/u);
      })
    );

    it.effect("keep their name if another one has the new name", () =>
      Effect.gen(function* () {
        const app = yield* openMenuItem("Rename");

        const taken =
          "Another environment of this project already has this name.";

        yield* app.type(label("Name"), "Production");

        yield* app.click(button("Save name"));

        yield* app.expect(Locator.text(taken)).toExist();

        yield* app.expect(row("Staging")).toExist();
      })
    );

    it.effect("switch at once, and back if the server does not answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(adminsOnly);

        yield* app.expect(adminsOnly).toBeChecked();

        yield* Ref.set(mood, "fading");

        yield* app.click(adminsOnly);

        yield* app.expect(adminsOnly).toBeChecked(false);

        yield* app.expect(adminsOnly).toHaveAttribute("aria-busy", "true");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(adminsOnly).toBeChecked();

        yield* app
          .expect(
            Locator.text(
              /^Louver did not answer\. Your change for “Production” may/u
            )
          )
          .toExist();
      })
    );

    it.effect("need their own key, after another one is deleted", () =>
      Effect.gen(function* () {
        const app = yield* openMenuItem("Delete");

        yield* app.type(label("Enter staging to delete it"), "staging");

        yield* app.click(button("Delete environment"));

        yield* app.click(button("Actions for Production"));

        yield* app.click(role("menuitem", { name: "Delete" }));

        yield* app
          .expect(label("Enter production to delete it"))
          .toHaveValue("");
      })
    );

    it.effect("may be gone, although the answer got lost", () =>
      Effect.gen(function* () {
        const app = yield* openMenuItem("Delete");
        const mood = yield* ServerMood;

        yield* app.type(label("Enter staging to delete it"), "staging");

        yield* Ref.set(mood, "mute");

        yield* app.click(button("Delete environment"));

        yield* app
          .expect(role("alert").pipe(inDialog))
          .toHaveText(/^Louver did not answer\. It may have worked anyway/u);

        yield* app.click(button("Cancel"));

        yield* app.expect(row("Staging")).toBeAbsent();
      })
    );

    it.effect("get another name", () =>
      Effect.gen(function* () {
        const app = yield* openMenuItem("Rename");

        yield* app.type(label("Name"), " ");

        yield* app.click(button("Save name"));

        yield* app.expect(Locator.text("Enter a name.")).toExist();

        yield* app.type(label("Name"), Str.repeat("a", 101));

        yield* app
          .expect(Locator.text("Use at most 100 characters."))
          .toExist();

        yield* app.type(label("Name"), "Rehearsal");

        yield* app.click(button("Save name"));

        yield* app.expect(row("Rehearsal")).toHaveText(/staging/u);

        yield* app.expect(role("dialog")).toBeAbsent();
      })
    );

    it.effect("keep saying what comes next, with the name of now", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("New environment"));

        yield* app.type(label("Name"), "Preview");

        yield* app.click(button("Create environment"));

        yield* app.click(button("Actions for Preview"));

        yield* app.click(role("menuitem", { name: "Rename" }));

        yield* app.type(label("Name"), "Rehearsal");

        yield* app.click(button("Save name"));

        yield* app.expect(Locator.text(/^“Rehearsal” is ready\./u)).toExist();
      })
    );

    it.effect("lead no further when somebody else deleted the new one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const ready = Locator.text(/^“Preview” is ready\./u);

        yield* app.click(button("New environment"));

        yield* app.type(label("Name"), "Preview");

        yield* app.click(button("Create environment"));

        yield* app.expect(ready).toExist();

        yield* deletesLikeSomebodyElse("Preview");

        yield* TestClock.adjust("2 minutes");

        yield* comeBack;

        yield* app.expect(row("Preview")).toBeAbsent();

        yield* app.expect(ready).toBeAbsent();
      })
    );

    it.effect("come after their form closed, and the next one stays", () =>
      Effect.gen(function* () {
        const app = yield* canaryAfter("Preview");

        yield* app.expect(row("Preview")).toExist();

        yield* app.expect(Locator.text(/^“Preview” is ready\./u)).toExist();
      })
    );

    it.effect("say outside the next form that a key was taken", () =>
      Effect.gen(function* () {
        const app = yield* canaryAfter("Staging");

        yield* app
          .expect(
            Locator.text(/^“Staging” was not created\. Another environment/u)
          )
          .toExist();

        yield* app
          .expect(Locator.text(/already has this key/u).pipe(inDialog))
          .toBeAbsent();
      })
    );

    it.effect("go away after the person entered the key", () =>
      Effect.gen(function* () {
        const app = yield* openMenuItem("Delete");

        yield* app
          .expect(Locator.text(/who belongs to each segment/u))
          .toExist();

        yield* app.type(label("Enter staging to delete it"), "Staging");

        yield* app.click(button("Delete environment"));

        yield* app
          .expect(Locator.text("This is not the key of the environment."))
          .toExist();

        yield* app.type(label("Enter staging to delete it"), "staging");

        yield* app.click(button("Delete environment"));

        yield* app.expect(row("Staging")).toBeAbsent();

        yield* app.expect(Locator.text("“Staging” is deleted.")).toExist();

        yield* app
          .expect(role("heading", { name: "Environments" }))
          .toBeFocused();
      })
    );
  }
);

layer(browserAt(url, { isRefusing: true, isSignedIn: true }), {
  buildPerTest: true,
})("the environments for somebody who lost the role a moment ago", (it) => {
  it.effect("stay, and the dialog says why", () =>
    Effect.gen(function* () {
      const app = yield* openMenuItem("Delete");

      yield* app.type(label("Enter staging to delete it"), "staging");

      yield* app.click(button("Delete environment"));

      yield* app
        .expect(role("alert").pipe(inDialog))
        .toHaveText("Only admins of the project and owners can change this.");
    })
  );

  it.effect("say outside the next form why one was not created", () =>
    Effect.gen(function* () {
      const app = yield* canaryAfter("Preview");

      yield* app
        .expect(Locator.text(/^“Preview” was not created\. Only admins/u))
        .toExist();

      yield* app.expect(role("alert").pipe(inDialog)).toHaveText("");
    })
  );
});

layer(browserAt(url, { isSignedIn: true, user: jonas }))(
  "the environments for an editor",
  (it) => {
    it.effect("can only be read", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text(/^You can only read these settings\./u))
          .toExist();

        yield* app.expect(row("Production")).toHaveText(/No/u);

        yield* app.expect(role("switch")).toBeAbsent();

        yield* app.expect(button("New environment")).toBeAbsent();

        yield* app.expect(button("Actions for Production")).toBeAbsent();
      })
    );
  }
);
