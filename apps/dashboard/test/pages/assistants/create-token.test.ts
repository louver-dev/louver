import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { retryWhenWell, returnLater } from "#test/setup/away.ts";
import {
  alert,
  browserAt,
  openApp,
  openAssistants,
} from "#test/setup/browser.ts";
import { newSecret } from "#test/setup/louver/access.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { withArcades } from "#test/setup/pages/project-list.ts";

const dialog = HtmlLocator.role("dialog");
const allProjects = HtmlLocator.role("checkbox", { name: /^All projects/u });
const canRead = HtmlLocator.role("radio", { name: /^Read only/u });
const canChange = HtmlLocator.role("radio", { name: /^Read and change/u });
const create = Locator.inside(dialog, button("Create token"));
const lifetime = HtmlLocator.label("Expires");
const name = HtmlLocator.label("Name", { exact: false });
const secret = HtmlLocator.label("Token");

const waiting = Locator.attr("aria-disabled", "true");

const openForm = Effect.tap(openAssistants, (app) =>
  app.click(button("Create token"))
);

const changeTooLate = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openForm>
) {
  yield* Effect.addFinalizer(() => lateAnswer);

  yield* app.type(name, "Typed too late");

  yield* app.change(lifetime, "forever");

  yield* app.change(canChange, { checked: true });

  yield* app.change(allProjects, { checked: false });
});

const expectWaiting = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openForm>
) {
  yield* app.expect(name).toHaveValue("Nightly report");

  yield* app.expect(lifetime).toHaveValue("quarter");

  yield* app.expect(canRead).toBeChecked();

  yield* app.expect(allProjects).toBeChecked();

  yield* app.expect(Locator.inside(waiting, name)).toExist();
});

layer(browserAt("/assistants", { isSignedIn: true }), { buildPerTest: true })(
  "a new token",
  (it) => {
    it.effect(
      "needs a name, and shows its secret until the dialog closes",
      () =>
        Effect.gen(function* () {
          const app = yield* openForm;

          yield* app.click(create);

          yield* app.expect(Locator.text("Give the token a name.")).toExist();

          yield* app.type(name, "Nightly report");

          yield* app.click(create);

          yield* app.expect(secret).toHaveValue(newSecret);

          yield* app.click(button("Done"));

          yield* app.expect(button("Delete: Nightly report")).toExist();

          yield* app.expect(Locator.text("Apr 1, 1970")).toExist();

          yield* app
            .expect(button("Change what Nightly report can do: Read only"))
            .toExist();

          yield* app.click(button("Create token"));

          yield* app.expect(secret).toBeAbsent();

          yield* app.expect(name).toHaveValue("");
        })
    );

    it.effect("can be sent again after its answer got lost", () =>
      Effect.gen(function* () {
        const app = yield* openForm;
        const mood = yield* ServerMood;

        yield* app.type(name, "Nightly report");

        yield* Ref.set(mood, "gone");

        yield* app.click(create);

        yield* app.expect(Locator.text(/^Louver did not answer/u)).toExist();

        yield* Ref.set(mood, "well");

        yield* app.click(create);

        yield* app.expect(secret).toHaveValue(newSecret);
      })
    );

    it.effect("takes no more changes while the server creates it", () =>
      Effect.gen(function* () {
        const app = yield* openForm;
        const mood = yield* ServerMood;

        yield* app.type(name, "Nightly report");

        yield* Ref.set(mood, "late");

        yield* app.click(create);

        yield* Ref.set(mood, "well");

        yield* changeTooLate(app);

        yield* expectWaiting(app);

        yield* lateAnswer;

        yield* app.click(button("Done"));

        yield* app.expect(button("Delete: Nightly report")).toExist();

        yield* app.expect(Locator.text("Apr 1, 1970")).toExist();
      })
    );

    it.effect("is only one token after a double click", () =>
      Effect.gen(function* () {
        const app = yield* openForm;
        const mood = yield* ServerMood;

        yield* app.type(name, "Nightly report");

        yield* Ref.set(mood, "late");

        yield* Effect.addFinalizer(() => lateAnswer);

        yield* app.submit(name);

        yield* app.submit(name);

        yield* Ref.set(mood, "well");

        yield* lateAnswer;

        const calls = yield* Effect.flatMap(ServerCalls, Ref.get);

        assert.lengthOf(
          Arr.filter(calls, (call) => call === "accessTokens.create"),
          1
        );

        yield* app.click(button("Done"));

        yield* app.expect(button("Delete: Nightly report")).toExist();
      })
    );

    it.effect("takes no changes in a form that opens again meanwhile", () =>
      Effect.gen(function* () {
        const app = yield* openForm;

        yield* app.type(name, "Nightly report");

        yield* closeEarly(app, create);

        yield* app.click(button("Create token"));

        yield* changeTooLate(app);

        yield* expectWaiting(app);

        yield* lateAnswer;

        yield* app.expect(secret).toHaveValue(newSecret);
      })
    );

    it.effect("that got lost after the form closed is news for the page", () =>
      Effect.gen(function* () {
        const app = yield* openForm;

        yield* app.type(name, "Nightly report");

        yield* closeEarly(app, create, { isLost: true });

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^Louver did not confirm one of your changes/u))
          .toExist();
      })
    );
  }
);

const limited = browserAt("/assistants", {
  access: { isLimited: true },
  isSignedIn: true,
});

layer(limited, { buildPerTest: true })("a new token with a limit", (it) => {
  it.effect("offers the latest day if the time was too long", () =>
    Effect.gen(function* () {
      const app = yield* openForm;

      yield* app.type(name, "Nightly report");

      yield* app.click(create);

      yield* app.expect(lifetime).toHaveValue("latest");

      yield* app.click(create);

      yield* app.click(button("Done"));

      yield* app.expect(Locator.text("Jan 31, 1970")).toExist();
    })
  );

  it.effect("shows a late limit in the form that asked", () =>
    Effect.gen(function* () {
      const app = yield* openForm;

      yield* app.type(name, "Nightly report");

      yield* closeEarly(app, create);

      yield* app.click(button("Create token"));

      yield* app.expect(name).toHaveValue("Nightly report");

      yield* lateAnswer;

      yield* app.expect(lifetime).toHaveValue("latest");

      yield* app.click(create);

      yield* app.click(button("Done"));

      yield* app.expect(button("Delete: Nightly report")).toExist();
    })
  );

  it.effect("leaves the next form alone if the limit comes late", () =>
    Effect.gen(function* () {
      const app = yield* openForm;
      const open = button("Create token");

      yield* app.type(name, "Nightly report");

      yield* closeEarly(app, create);

      yield* lateAnswer;

      yield* app
        .expect(Locator.text(/^Louver did not confirm one of your changes/u))
        .toExist();

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("");

      yield* app.expect(lifetime).toHaveValue("quarter");
    })
  );
});

const manyProjects = browserAt("/assistants", withArcades(12));

layer(manyProjects, { buildPerTest: true })(
  "a new token while the projects did not load",
  (it) => {
    it.effect("is not sent before the person can choose them", () =>
      Effect.gen(function* () {
        const app = yield* openForm;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "listless");

        yield* returnLater;

        yield* app.expect(alert).toHaveText("Your projects did not load.");

        yield* app.type(name, "Nightly report");

        yield* app.submit(name);

        yield* Ref.set(mood, "well");

        yield* app.click(button("Try again"));

        yield* app.expect(allProjects).toBeChecked();

        yield* app.expect(secret).toBeAbsent();

        yield* app.click(create);

        yield* app.expect(secret).toHaveValue(newSecret);
      })
    );

    it.effect("is not offered if the projects fail at the first visit", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "listless");

        const app = yield* openApp;

        yield* app.expect(button("Create token")).toBeAbsent();

        yield* retryWhenWell(app);

        yield* app.click(button("Create token"));

        yield* app.expect(allProjects).toBeChecked();
      })
    );
  }
);
