import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, mira } from "#test/setup/kiosk.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { attributesOf } from "#test/setup/louver/rules/attributes.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { createCanary } from "#test/setup/new-checkout.ts";
import { button, heading, rowheader } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

type App = Effect.Success<typeof openApp>;

const url = "/projects/kiosk/settings?view=attributes";
const save = button("Save attribute");
const dialog = role("dialog");

const field = (name: string) =>
  label(name, { exact: false }).pipe(Locator.inside(dialog));

const attribute = field("Attribute");
const values = field("Values");

const plan = {
  attribute: "plan",
  kind: "user",
  types: [],
  values: ["free", "pro"],
};

const withPlan = () => ({ attributes: attributesOf([plan]), isSignedIn: true });

const rowOf = (name: string) => role("row", { name: new RegExp(name, "u") });

const write = Effect.fnUntraced(function* (
  app: App,
  name: string,
  written: string
) {
  yield* app.click(button("New attribute"));

  yield* app.type(attribute, name);

  yield* app.type(values, written);
});

layer(browserAt(url, withPlan()), { buildPerTest: true })(
  "the attributes of a project",
  (it) => {
    it.effect("show what a person entered beside what apps describe", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(rowOf("plan")).toHaveText(/user.*free, pro.*Apps/u);

        yield* write(app, " tier ", 'gold, "a, b"');

        yield* app.type(field("Kind"), "team");

        yield* app.click(save);

        yield* app.expect(heading("Attributes 2")).toBeFocused();

        yield* app.expect(Locator.text("“tier” is saved.")).toExist();

        yield* app
          .expect(rowOf("tier"))
          .toHaveText(/team.*gold, "a, b".*People/u);
      })
    );

    it.effect("take more values for one that an app describes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* write(app, "plan", "max");

        yield* app.click(save);

        yield* app
          .expect(rowOf("plan"))
          .toHaveText(/free, pro, max.*Apps and people/u);
      })
    );

    it.effect("need no values for a number", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* write(app, "seats", "");

        yield* app.change(role("radio", { name: /^Any number/u }), "number");

        yield* app.expect(values).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(rowOf("seats")).toHaveText(/Any number.*People/u);
      })
    );

    it.effect("say what is missing or wrong in the form", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* write(app, "key", " , ");

        yield* app.type(field("Kind"), "my team");

        yield* app.click(save);

        yield* Effect.forEach(
          [
            /another name than “key”/u,
            /^Use at most 128 letters/u,
            /^Enter at least one value\./u,
          ],
          (problem) => app.expect(Locator.text(problem)).toExist(),
          { concurrency: 1, discard: true }
        );

        yield* app.type(values, `gold, ${Str.repeat("x", 257)}`);

        yield* app.expect(Locator.text(/^A value can have at most/u)).toExist();
      })
    );

    it.effect(
      "can be written one after the other, while the server works",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* write(app, "tier", "gold");

          yield* closeEarly(app, save);

          yield* app.click(button("New attribute"));

          yield* app.expect(attribute).toHaveValue("");

          yield* app.type(attribute, "tier");

          yield* app.type(values, "gold");

          yield* lateAnswer;

          yield* app.expect(rowOf("tier")).toExist();

          yield* app.expect(attribute).toHaveValue("tier");

          yield* app.expect(heading("Attributes 2")).toBeFocused(false);
        })
    );

    it.effect("keep what the person adds while the server saves", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* write(app, "tier", "gold");

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* app.type(values, "gold, silver");

        yield* lateAnswer;

        yield* app.expect(rowOf("tier")).toHaveText(/gold.*People/u);

        yield* app.expect(dialog).toExist();

        yield* app.expect(values).toHaveValue("gold, silver");
      })
    );

    it.effect("say before a deletion that an app can bring it back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* write(app, "tier", "gold");

        yield* app.click(save);

        yield* app.click(button("Delete: tier (user)"));

        yield* app.expect(Locator.text("Rules that use it stay.")).toExist();

        yield* app.click(button("Cancel"));

        yield* app.click(button("Delete: plan (user)"));

        yield* app.expect(Locator.text(/comes back within a day\./u)).toExist();

        yield* app.click(button("Delete"));

        yield* app.expect(rowheader(/^plan/u)).toBeAbsent();

        yield* app.expect(heading("Attributes 1")).toBeFocused();
      })
    );
  }
);

const described = attributesOf([plan]);

layer(browserAt(url, { attributes: described, isSignedIn: true }), {
  buildPerTest: true,
})("the attributes of a project while an app starts", (it) => {
  it.effect("show a new one without a reload", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* Ref.set(described, [plan, { ...plan, attribute: "country" }]);

      yield* createCanary;

      yield* app.expect(rowheader(/^country/u)).toExist();
    })
  );

  it.effect("show a new one in a search from before too", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const search = role("searchbox", { name: "Search attributes" });

      yield* Ref.set(described, [plan]);

      yield* app.type(search, "region");

      yield* app.expect(heading("No attribute found")).toExist();

      yield* app.type(search, "");

      yield* app.expect(rowheader(/^plan/u)).toExist();

      yield* Ref.set(described, [plan, { ...plan, attribute: "region" }]);

      yield* createCanary;

      yield* app.expect(rowheader(/^region/u)).toExist();

      yield* app.type(search, "region");

      yield* app.expect(rowheader(/^plan/u)).toBeAbsent();

      yield* app.expect(rowheader(/^region/u)).toExist();
    })
  );

  it.effect("say in an open question that the app brings it back", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* write(app, "tier", "gold");

      yield* app.click(save);

      yield* app.click(button("Delete: tier (user)"));

      yield* Ref.update(described, Arr.append({ ...plan, attribute: "tier" }));

      yield* createCanary;

      yield* app
        .expect(Locator.text(/but without what people entered\./u))
        .toExist();
    })
  );
});

layer(browserAt(url, { ...withPlan(), isRefusing: true }))(
  "an attribute that the server refused",
  (it) => {
    it.effect("stays in the form, and a closed form says it on the page", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* write(app, "tier", "gold");

        yield* app.click(save);

        yield* app.expect(role("alert")).toHaveText(/^Only editors/u);

        yield* app.expect(attribute).toHaveValue("tier");

        yield* closeEarly(app, save);

        yield* write(app, "tier", "gold");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^“tier” is unchanged\. Only editors/u))
          .toExist();

        yield* app
          .expect(role("alert").pipe(Locator.inside(dialog)))
          .toHaveText("");
      })
    );
  }
);

layer(browserAt(url, { ...withPlan(), hasTooManyAttributes: true }))(
  "a project with too many attributes",
  (it) => {
    it.effect("takes no new one, and says what to do", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* write(app, "tier", "gold");

        yield* app.click(save);

        yield* app.expect(role("alert")).toHaveText(/too many attributes/u);
      })
    );
  }
);

layer(browserAt(url, { ...withPlan(), user: jonas }))(
  "the attributes of a project for an editor",
  (it) => {
    it.effect("can change", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("New attribute"));

        yield* app.expect(dialog).toExist();

        yield* app.expect(Locator.text(/^You can only read/u)).toBeAbsent();
      })
    );
  }
);

layer(browserAt(url, { ...withPlan(), user: mira }))(
  "the attributes of a project for a viewer",
  (it) => {
    it.effect("can only be read", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(rowOf("plan")).toExist();

        yield* app
          .expect(Locator.text(/^You can only read the attributes\./u))
          .toExist();

        yield* app.expect(button("New attribute")).toBeAbsent();

        yield* app.expect(button("Delete: plan (user)")).toBeAbsent();
      })
    );
  }
);

layer(browserAt(url, { isSignedIn: true, user: mira }))(
  "a project without attributes for a viewer",
  (it) => {
    it.effect("does not ask for one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(
            Locator.text(
              "No app has described the attributes of its users yet."
            )
          )
          .toExist();
      })
    );
  }
);
