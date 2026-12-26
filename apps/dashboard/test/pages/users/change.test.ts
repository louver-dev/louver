import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt } from "../../setup/browser.ts";
import { jonas, lena, mira, tom } from "../../setup/kiosk.ts";
import { linkToken } from "../../setup/louver/people.ts";
import { openUsers } from "../../setup/open-page.ts";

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
  }
);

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

const outdated = browserAt("/users", {
  formerOwner: jonas.id,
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
    })
  );
});
