import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings";
const button = (name: string) => role("button", { name });
const dialog = (name: string) => role("dialog", { name });
const item = (name: string) => role("menuitem", { name });
const row = (name: string) => role("row", { name: new RegExp(name, "u") });
const inDialog = Locator.inside(role("dialog"));

const deleteEarly = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  { key, name }: { readonly key: string; readonly name: string }
) {
  yield* app.click(button(`Actions for ${name}`));

  yield* app.click(item("Delete"));

  yield* app.type(label(`Enter ${key} to delete it`), key);

  yield* closeEarly(app, button("Delete environment"));
});

const staging = { key: "staging", name: "Staging" };

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "an environment that goes away after its question closed",
  (it) => {
    it.effect("leaves the list, and the question about another works", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* deleteEarly(app, staging);

        yield* app.click(button("Actions for Production"));

        yield* app.click(item("Delete"));

        yield* app
          .expect(button("Delete environment"))
          .toHaveAttribute("aria-disabled", false);

        yield* lateAnswer;

        yield* app.expect(row("Staging")).toBeAbsent();

        yield* app.expect(dialog("Delete Production?")).toExist();

        yield* app
          .expect(role("heading", { name: "Environments" }))
          .toBeFocused(false);
      })
    );

    it.effect("leaves the list, also when another part is open", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* deleteEarly(app, staging);

        yield* router.navigate(`${url}?view=members`);

        yield* lateAnswer;

        yield* router.navigate(url);

        yield* app.expect(row("Production")).toExist();

        yield* app.expect(row("Staging")).toBeAbsent();
      })
    );
  }
);

layer(browserAt(url, { isSignedIn: true }))(
  "the question about an environment after a visit to another page",
  (it) => {
    it.effect("is closed, and does not know the key any more", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const key = label("Enter staging to delete it");

        yield* app.click(button("Actions for Staging"));

        yield* app.click(item("Delete"));

        yield* app.type(key, "staging");

        yield* visitProfile(app);

        yield* app.expect(row("Staging")).toExist();

        yield* app.expect(key).toBeAbsent();

        yield* app.click(button("Actions for Staging"));

        yield* app.click(item("Delete"));

        yield* app.expect(key).toHaveValue("");
      })
    );
  }
);

layer(browserAt(url, { isRefusing: true, isSignedIn: true }), {
  buildPerTest: true,
})("an environment that the server keeps after its question closed", (it) => {
  it.effect("keeps its name too, and the form for another says nothing", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Actions for Staging"));

      yield* app.click(item("Rename"));

      yield* app.type(label("Name"), "Rehearsal");

      yield* closeEarly(app, button("Save name"));

      yield* app.click(button("Actions for Production"));

      yield* app.click(item("Rename"));

      yield* lateAnswer;

      yield* app
        .expect(Locator.text(/^“Staging” is unchanged\. Only admins/u))
        .toExist();

      yield* app.expect(role("alert").pipe(inDialog)).toHaveText("");
    })
  );

  it.effect("stays, and the page says why", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* deleteEarly(app, staging);

      yield* app.click(button("New environment"));

      yield* lateAnswer;

      yield* app
        .expect(Locator.text(/^“Staging” is unchanged\. Only admins/u))
        .toExist();

      yield* app.expect(dialog("New environment")).toExist();
    })
  );
});

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "an environment with a new name after its form closed",
  (it) => {
    it.effect("shows the name, and the next dialog stays", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Actions for Staging"));

        yield* app.click(item("Rename"));

        yield* app.type(label("Name"), "Rehearsal");

        yield* closeEarly(app, button("Save name"));

        yield* app.click(button("Actions for Production"));

        yield* app.click(item("Rename"));

        yield* lateAnswer;

        yield* app.expect(row("Rehearsal")).toExist();

        yield* app.expect(dialog("Rename Production")).toExist();

        yield* app.expect(label("Name")).toHaveValue("Production");
      })
    );

    it.effect("shows the name, and the question about it stays", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Actions for Staging"));

        yield* app.click(item("Rename"));

        yield* app.type(label("Name"), "Rehearsal");

        yield* closeEarly(app, button("Save name"));

        yield* app.click(button("Actions for Staging"));

        yield* app.click(item("Delete"));

        yield* lateAnswer;

        yield* app.expect(row("Rehearsal")).toExist();

        yield* app.expect(dialog("Delete Staging?")).toExist();
      })
    );
  }
);

layer(browserAt(`${url}?view=members`, { isSignedIn: true }), {
  buildPerTest: true,
})("a member after the dialog about them closed", (it) => {
  it.effect("leaves the list, and the form that is open stays", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Remove: Mira Baumann"));

      yield* closeEarly(app, button("Remove"));

      yield* app.click(button("Add member"));

      yield* lateAnswer;

      yield* app.expect(row("Mira")).toBeAbsent();

      yield* app.expect(dialog("Add member")).toExist();
    })
  );
});

layer(browserAt(`${url}?view=sdk-keys`, { isSignedIn: true }), {
  buildPerTest: true,
})("an SDK key after its dialog closed", (it) => {
  it.effect("goes away with another one, and the next form stays", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const names = ["Checkout", "Till"];

      for (const name of names) {
        yield* app.click(button("New SDK key"));

        yield* app.type(label("Name", { exact: false }), name);

        yield* app.click(button("Create key"));

        yield* app.click(button("Done"));
      }

      for (const name of names) {
        yield* app.click(button(`Delete: ${name}`));

        yield* closeEarly(app, button("Delete"));
      }

      yield* app.click(button("New SDK key"));

      yield* lateAnswer;

      yield* app.expect(dialog("New SDK key")).toExist();

      yield* app.expect(row("Checkout")).toBeAbsent();

      yield* app.expect(row("Till")).toBeAbsent();
    })
  );

  it.effect("waits with its secret until the next question closes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      const create = Effect.fnUntraced(function* (name: string) {
        yield* app.click(button("New SDK key"));

        yield* app.type(label("Name", { exact: false }), name);
      });

      yield* create("Checkout");

      yield* app.click(button("Create key"));

      yield* app.click(button("Done"));

      yield* create("Till");

      yield* closeEarly(app, button("Create key"));

      yield* app.click(button("Delete: Checkout"));

      yield* lateAnswer;

      yield* app
        .expect(role("alertdialog", { name: "Delete “Checkout”?" }))
        .toExist();

      yield* app.click(button("Cancel"));

      yield* app.expect(dialog("Copy your SDK key")).toExist();
    })
  );
});

layer(browserAt(`${url}?view=project`, { isRefusing: true, isSignedIn: true }))(
  "a project that the server keeps after its question closed",
  (it) => {
    it.effect("stays, and the page says why", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete project"));

        yield* app.type(label("Enter kiosk to delete it"), "kiosk");

        yield* closeEarly(app, button("Delete project").pipe(inDialog));

        yield* lateAnswer;

        yield* app
          .expect(role("alert"))
          .toHaveText("Only admins of the project and owners can change this.");
      })
    );
  }
);
