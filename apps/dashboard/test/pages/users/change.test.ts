import { layer } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import { MemberSchema } from "@louver/contracts/project/member";
import { ProjectSchema } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveWhileSaving, visitProfile } from "../../setup/away.ts";
import { browserAt, openUsers } from "../../setup/browser.ts";
import { bakery, jonas, kiosk, lena, mira, tom } from "../../setup/kiosk.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { linkToken } from "../../setup/louver/people.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const heading = (name: string) => HtmlLocator.role("heading", { name });
const item = (name: string) => HtmlLocator.role("menuitem", { name });

const actions = ({ name }: { readonly name: string }) =>
  button(`Actions for ${name}`);

const answer = (question: string, name: string) =>
  Locator.inside(
    HtmlLocator.role("alertdialog", { name: question }),
    button(name)
  );

const jonasAsOwner = Struct.assign(jonas, { owner: true });

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the page of the users with one owner",
  (it) => {
    it.effect("says why the owner has no actions", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app
          .expect(
            Locator.text("Lena Hofmann is the only owner", { exact: false })
          )
          .toExist();

        yield* app.expect(actions(lena)).toBeAbsent();
      })
    );

    it.effect("makes somebody an owner after a yes", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(actions(jonas));

        yield* app.click(item("Make owner"));

        yield* app.click(answer("Make Jonas Öztürk an owner?", "Make owner"));

        yield* app
          .expect(Locator.text("Jonas Öztürk is an owner now."))
          .toExist();

        yield* app.expect(actions(lena)).toExist();
      })
    );

    it.effect("removes a user after a yes", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(actions(tom));

        yield* app.click(item("Remove"));

        yield* app.click(answer("Remove Tom Keller?", "Cancel"));

        yield* app.expect(actions(tom)).toExist();

        yield* app.click(actions(tom));

        yield* app.click(item("Remove"));

        yield* app.click(answer("Remove Tom Keller?", "Remove"));

        yield* app.expect(Locator.text("Tom Keller is removed.")).toExist();

        yield* app.expect(actions(tom)).toBeAbsent();

        yield* app.expect(heading("All users 3")).toBeFocused();
      })
    );

    it.effect("removes a user, also when the owner leaves at once", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(actions(tom));

        yield* app.click(item("Remove"));

        yield* leaveWhileSaving(app, ["Remove"]);

        yield* app.expect(heading("All users 3")).toExist();

        yield* app.expect(actions(tom)).toBeAbsent();
      })
    );

    it.effect("may have removed a user, although the answer got lost", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(actions(tom));

        yield* app.click(item("Remove"));

        yield* closeEarly(app, answer("Remove Tom Keller?", "Remove"), {
          isLost: true,
        });

        yield* lateAnswer;

        yield* app
          .expect(
            Locator.text(/^Louver did not answer\. The change for Tom Keller/u)
          )
          .toExist();
      })
    );

    it.effect("shows a link for a new password once, after a yes", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const link = HtmlLocator.label("Link");

        yield* app.click(actions(mira));

        yield* app.click(item("Link for a new password"));

        yield* app
          .expect(
            Locator.text("all sessions and access tokens", { exact: false })
          )
          .toExist();

        yield* app.click(button("Create link"));

        yield* app
          .expect(link)
          .toHaveValue(`https://louver.example/set-password#${linkToken}`);

        yield* app.click(button("Done"));

        yield* app.expect(link).toBeAbsent();

        yield* app.click(actions(mira));

        yield* app.click(item("Link for a new password"));

        yield* app.expect(button("Create link")).toExist();
      })
    );

    it.effect("asks nothing again after a visit to another page", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(actions(mira));

        yield* app.click(item("Link for a new password"));

        yield* app.click(button("Cancel"));

        yield* visitProfile(app);

        yield* app.expect(actions(mira)).toExist();

        yield* app.expect(button("Create link")).toBeAbsent();
      })
    );
  }
);

const memberIn = (
  project: typeof kiosk,
  person: typeof mira,
  role: "admin" | "editor" | "viewer"
) => MemberSchema.make({ role, projectId: project.id, userId: person.id });

const nameIt = (name: string, number: number) =>
  ProjectSchema.make({
    ...kiosk,
    id: ProjectIdSchema.make(`019c0000-0000-7000-8000-00000000000${number}`),
    name: NameSchema.make(name),
  });

const shop = nameIt("Shop", 3);
const blog = nameIt("Blog", 4);

const withRoles = browserAt("/users", {
  isSignedIn: true,
  members: [
    memberIn(kiosk, jonas, "viewer"),
    memberIn(bakery, jonas, "admin"),
    memberIn(kiosk, mira, "editor"),
    memberIn(bakery, mira, "editor"),
    memberIn(shop, mira, "viewer"),
    memberIn(blog, mira, "admin"),
  ],
  projects: [kiosk, bakery, shop, blog],
});

layer(withRoles)("the rights in the list of users", (it) => {
  it.effect("are the roles in the projects, the strongest first", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* Effect.forEach(
        [
          "Owner",
          "Admin in Bakery, Viewer in Kiosk",
          "Admin in Blog, Editor in Kiosk, 2 more",
          "No project yet",
        ],
        (rights) =>
          app.expect(HtmlLocator.role("cell", { name: rights })).toExist(),
        { concurrency: 1, discard: true }
      );
    })
  );
});

const twoOwners = browserAt("/users", {
  isSignedIn: true,
  people: [jonasAsOwner, lena],
});

layer(twoOwners, { buildPerTest: true })("an owner among others", (it) => {
  it.effect("gives up the own rights and sees the pages that are left", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* app.click(actions(lena));

      yield* app.click(item("Take owner rights away"));

      yield* app.click(
        answer("Give up your owner rights?", "Take owner rights away")
      );

      yield* app.expect(heading("Profile")).toExist();

      yield* app
        .expect(HtmlLocator.role("link", { name: "Users" }))
        .toBeAbsent();
    })
  );

  it.effect("removes the own account and comes to the sign-in", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* app.click(actions(lena));

      yield* app.click(item("Remove"));

      yield* app.click(answer("Remove your own account?", "Remove"));

      yield* app.expect(button("Sign in")).toExist();

      yield* app
        .expect(
          Locator.text(
            "Your account is removed. You cannot sign in with it any more."
          )
        )
        .toExist();

      yield* app
        .expect(Locator.text("Your session is over", { exact: false }))
        .toBeAbsent();
    })
  );
});

const invitedOwner = browserAt("/users", {
  invited: jonas.id,
  isSignedIn: true,
  people: [jonasAsOwner, lena],
});

layer(invitedOwner)("an owner beside one who is only invited", (it) => {
  it.effect("cannot go before the other one can sign in", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* app
        .expect(
          Locator.text("Lena Hofmann is the only owner who can sign in.", {
            exact: false,
          })
        )
        .toExist();

      yield* app.expect(actions(lena)).toBeAbsent();

      yield* app
        .expect(HtmlLocator.role("row", { name: /Jonas Öztürk/u }))
        .toHaveText(/Invited/u);

      yield* app.click(actions(jonas));

      yield* app.expect(item("Remove")).toExist();
    })
  );
});

const nora = Struct.assign(tom, {
  email: "nora@kiosk.example",
  id: UserIdSchema.make("nora"),
  name: "Nora Lind",
});

const outdated = browserAt("/users", {
  before: [jonasAsOwner, lena, nora],
  isSignedIn: true,
});

layer(outdated, { buildPerTest: true })("a list from before", (it) => {
  it.effect("says that nobody else is an owner any more", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* app.click(actions(lena));

      yield* app.click(item("Remove"));

      yield* app.click(answer("Remove your own account?", "Remove"));

      yield* app
        .expect(HtmlLocator.role("alert"))
        .toHaveText(/^No other owner can sign in\./u);

      yield* app.click(button("Cancel"));

      yield* app.expect(heading("All users 4")).toBeFocused();
    })
  );

  it.effect("loses a user who turns out to be gone", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* app.click(actions(nora));

      yield* app.click(item("Link for a new password"));

      yield* app.click(button("Create link"));

      yield* app
        .expect(HtmlLocator.role("alert"))
        .toHaveText("This account does not exist any more.");

      yield* app.expect(Locator.text(/^Louver did not confirm/u)).toBeAbsent();

      yield* app.click(button("Cancel"));

      yield* app.expect(actions(nora)).toBeAbsent();

      yield* app.expect(heading("All users 4")).toBeFocused();
    })
  );

  it.effect("gets a user whom somebody else invited a moment ago", () =>
    Effect.gen(function* () {
      const app = yield* openUsers;

      yield* app.click(button("Invite user"));

      yield* app.type(HtmlLocator.label("Name", { exact: false }), mira.name);

      yield* app.type(HtmlLocator.label("Email", { exact: false }), mira.email);

      yield* app.click(button("Create link"));

      yield* app
        .expect(
          Locator.text("Somebody with this email already has an account.")
        )
        .toExist();

      yield* app.click(button("Cancel"));

      yield* app.expect(actions(mira)).toExist();
    })
  );
});
