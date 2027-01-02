import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openUsers } from "#test/setup/browser.ts";
import { mira } from "#test/setup/kiosk.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { linkToken } from "#test/setup/louver/people/people.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, menuItem } from "#test/setup/pages/by-name.ts";
import { projectSearch, withArcades } from "#test/setup/pages/project-list.ts";

const email = HtmlLocator.label("Email", { exact: false });
const invite = button("Invite user");
const link = HtmlLocator.label("Link");
const name = HtmlLocator.label("Name", { exact: false });
const owner = HtmlLocator.label("Owner", { exact: false });
const submit = button("Create link");
const text = (part: string) => Locator.text(part, { exact: false });

const waiting = Locator.attr("aria-disabled", "true");

const actions = button("Actions for Nora Lind");

const answerIn = (label: string) =>
  button(label).pipe(Locator.inside(HtmlLocator.role("alertdialog")));

const nextStep = text("Next step: give Nora Lind a role");

const fillInvitation = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openUsers>,
  address: string
) {
  yield* app.click(invite);

  yield* app.type(name, "Nora Lind");

  yield* app.type(email, address);
});

const changeTooLate = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openUsers>
) {
  yield* Effect.addFinalizer(() => lateAnswer);

  yield* app.type(name, "Typed too late");

  yield* app.type(email, "late@kiosk.example");

  yield* app.change(owner, { checked: false });

  yield* app.submit(name);
});

const expectWaiting = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openUsers>
) {
  yield* app.expect(name).toHaveValue("Nora Lind");

  yield* app.expect(email).toHaveValue("nora@kiosk.example");

  yield* app.expect(Locator.inside(waiting, owner)).toBeChecked();
});

const inviteNora = Effect.gen(function* () {
  const app = yield* openUsers;

  yield* fillInvitation(app, "nora@kiosk.example");

  yield* app.click(submit);

  yield* app
    .expect(link)
    .toHaveValue(`https://louver.example/set-password#${linkToken}`);

  yield* app.click(button("Done"));

  yield* app.expect(link).toBeAbsent();

  yield* app.expect(nextStep).toExist();

  return app;
});

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the next step after an invitation",
  (it) => {
    it.effect(
      "leads to the members, and stays until the person closes it",
      () =>
        Effect.gen(function* () {
          const app = yield* inviteNora;

          yield* app
            .expect(HtmlLocator.role("link", { name: "Members of Kiosk" }))
            .toHaveAttribute("href", "/projects/kiosk/settings?view=members");

          yield* app.click(actions);

          yield* app.click(menuItem("Remove"));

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

        yield* app.click(menuItem("Remove"));

        yield* app.click(answerIn("Remove"));

        yield* app.expect(text("Nora Lind is removed.")).toExist();

        yield* app.expect(nextStep).toBeAbsent();
      })
    );
  }
);

const pickerForNora = HtmlLocator.role("combobox", {
  name: "Project for Nora Lind",
});

layer(
  browserAt("/users", { isSignedIn: true, projects: withArcades(40).projects }),
  { buildPerTest: true }
)("the next step after an invitation, with 41 projects", (it) => {
  it.effect("leads to the members of the picked project", () =>
    Effect.gen(function* () {
      const app = yield* inviteNora;
      const router = yield* Router.Router;

      yield* app.keydown(pickerForNora, "ArrowDown");

      yield* app.type(projectSearch, "kiosk");

      yield* app.keydown(projectSearch, "Enter");

      yield* app
        .expect(HtmlLocator.role("heading", { name: /^Members/u }))
        .toExist();

      expect(router.location().url).toBe(
        "/projects/kiosk/settings?view=members"
      );
    })
  );

  it.effect("leaves the person alone who looks for somebody meanwhile", () =>
    Effect.gen(function* () {
      const app = yield* inviteNora;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* app.keydown(pickerForNora, "ArrowDown");

      yield* app.type(projectSearch, "kiosk");

      yield* Ref.set(mood, "hesitant");

      yield* app.keydown(projectSearch, "Enter");

      yield* leaveFor("/users?query=lena");

      yield* TestClock.adjust("20 seconds");

      expect(router.location().url).toBe("/users?query=lena");
    })
  );
});

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "an invitation",
  (it) => {
    it.effect("of an owner needs no next step", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* fillInvitation(app, "nora@kiosk.example");

        yield* app.click(owner);

        yield* app.click(submit);

        yield* app.click(button("Done"));

        yield* app
          .expect(Locator.text("Nora Lind is invited and sees all projects."))
          .toExist();

        yield* app.expect(text("Next step")).toBeAbsent();

        yield* app.click(invite);

        yield* app.expect(name).toHaveValue("");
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

    it.effect("can go out again after its answer got lost", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const mood = yield* ServerMood;

        yield* fillInvitation(app, "nora@kiosk.example");

        yield* Ref.set(mood, "gone");

        yield* app.click(submit);

        yield* app.expect(text("Louver did not answer.")).toExist();

        yield* Ref.set(mood, "well");

        yield* app.click(submit);

        yield* app.expect(link).toExist();
      })
    );

    it.effect("takes no more changes while the server creates the user", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const mood = yield* ServerMood;

        yield* fillInvitation(app, "nora@kiosk.example");

        yield* app.click(owner);

        yield* Ref.set(mood, "late");

        yield* app.click(submit);

        yield* Ref.set(mood, "well");

        yield* changeTooLate(app);

        yield* expectWaiting(app);

        yield* lateAnswer;

        yield* app.click(button("Done"));

        yield* app
          .expect(Locator.text("Nora Lind is invited and sees all projects."))
          .toExist();
      })
    );

    it.effect("takes no changes in a form that opens again meanwhile", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* fillInvitation(app, "nora@kiosk.example");

        yield* app.click(owner);

        yield* closeEarly(app, submit);

        yield* app.click(invite);

        yield* changeTooLate(app);

        yield* expectWaiting(app);

        yield* lateAnswer;

        yield* app.expect(link).toExist();
      })
    );

    it.effect("that got lost after the form closed is news for the page", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* fillInvitation(app, "nora@kiosk.example");

        yield* closeEarly(app, submit, { isLost: true });

        yield* lateAnswer;

        yield* app
          .expect(text("Louver did not confirm one of your changes."))
          .toExist();
      })
    );

    it.effect("that fails late says so in its own form", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* fillInvitation(app, mira.email);

        yield* closeEarly(app, submit);

        yield* app.click(invite);

        yield* app.expect(name).toHaveValue("Nora Lind");

        yield* app.expect(submit).toHaveAttribute("aria-disabled", "true");

        yield* lateAnswer;

        yield* app
          .expect(text("Somebody with this email already has an account."))
          .toExist();

        yield* app.expect(submit).toHaveAttribute("aria-disabled", false);
      })
    );

    it.effect("that fails late leaves the form for the next user alone", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* fillInvitation(app, mira.email);

        yield* closeEarly(app, submit);

        yield* lateAnswer;

        yield* app
          .expect(text("Louver did not confirm one of your changes."))
          .toExist();

        yield* app.click(invite);

        yield* app.expect(name).toHaveValue("");

        yield* app
          .expect(text("Somebody with this email already has an account."))
          .toBeAbsent();
      })
    );
  }
);

const mailing = browserAt("/users", { isSignedIn: true, sendsMails: true });

layer(mailing)("an invitation by mail", (it) => {
  it.effect("says where the link goes, and shows it too", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* fillInvitation(app, "nora@kiosk.example");

      yield* app.click(submit);

      yield* app
        .expect(text("Louver sends the link to nora@kiosk.example."))
        .toExist();

      yield* app
        .expect(link)
        .toHaveValue(`https://louver.example/set-password#${linkToken}`);
    })
  );
});
