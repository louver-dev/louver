import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openUsers } from "../../setup/browser.ts";
import { mira } from "../../setup/kiosk.ts";
import { linkToken } from "../../setup/louver/people.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const email = HtmlLocator.label("Email", { exact: false });
const invite = button("Invite user");
const link = HtmlLocator.label("Link");
const name = HtmlLocator.label("Name", { exact: false });
const submit = button("Create link");
const text = (part: string) => Locator.text(part, { exact: false });

const actions = button("Actions for Nora Lind");
const item = (label: string) => HtmlLocator.role("menuitem", { name: label });

const answerIn = (label: string) =>
  button(label).pipe(Locator.inside(HtmlLocator.role("alertdialog")));

const nextStep = text("Next step: give Nora Lind a role");

const inviteNora = Effect.gen(function* () {
  const app = yield* openUsers;

  yield* app.click(invite);

  yield* app.type(name, "Nora Lind");

  yield* app.type(email, "nora@kiosk.example");

  yield* app.click(submit);

  yield* app.click(button("Done"));

  yield* app.expect(nextStep).toExist();

  return app;
});

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the next step after an invitation",
  (it) => {
    it.effect("stays until the person closes it", () =>
      Effect.gen(function* () {
        const app = yield* inviteNora;

        yield* app.click(actions);

        yield* app.click(item("Remove"));

        yield* app.click(answerIn("Cancel"));

        yield* app.expect(nextStep).toExist();

        yield* app.click(button("Close"));

        yield* app.expect(nextStep).toBeAbsent();

        yield* app
          .expect(HtmlLocator.role("heading", { name: /^All users/u }))
          .toBeFocused();
      })
    );

    it.effect("goes away with the invited person", () =>
      Effect.gen(function* () {
        const app = yield* inviteNora;

        yield* app.click(actions);

        yield* app.click(item("Remove"));

        yield* app.click(answerIn("Remove"));

        yield* app.expect(text("Nora Lind is removed.")).toExist();

        yield* app.expect(nextStep).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "an invitation",
  (it) => {
    it.effect("shows its link once, and then what comes next", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(invite);

        yield* app.type(name, "Nora Lind");

        yield* app.type(email, "nora@kiosk.example");

        yield* app.click(submit);

        yield* app
          .expect(link)
          .toHaveValue(`https://louver.example/set-password#${linkToken}`);

        yield* app.click(button("Done"));

        yield* app.expect(link).toBeAbsent();

        yield* app.expect(button("Actions for Nora Lind")).toExist();

        yield* app.expect(text("Next step: give Nora Lind a role")).toExist();

        yield* app
          .expect(HtmlLocator.role("link", { name: "Members of Kiosk" }))
          .toHaveAttribute("href", "/projects/kiosk/settings?view=members");
      })
    );

    it.effect("of an owner needs no next step", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(invite);

        yield* app.type(name, "Nora Lind");

        yield* app.type(email, "nora@kiosk.example");

        yield* app.click(HtmlLocator.label("Owner", { exact: false }));

        yield* app.click(submit);

        yield* app.click(button("Done"));

        yield* app
          .expect(Locator.text("Nora Lind is invited and sees all projects."))
          .toExist();

        yield* app.expect(text("Next step")).toBeAbsent();
      })
    );

    it.effect("says at the field that somebody has the email", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(invite);

        yield* app.click(submit);

        yield* app.expect(Locator.text("Enter a name.")).toExist();

        yield* app.type(name, "Nora Lind");

        yield* app.type(email, mira.email);

        yield* app.click(submit);

        yield* app
          .expect(
            Locator.text("Somebody with this email already has an account.")
          )
          .toExist();

        yield* app.expect(name).toHaveValue("Nora Lind");
      })
    );
  }
);
