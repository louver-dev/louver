import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import {
  browserAt,
  openApp,
  openAssistants,
  openUsers,
} from "#test/setup/browser.ts";
import { lena, mira } from "#test/setup/kiosk.ts";
import { releaseToken } from "#test/setup/louver/access.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { passphrase } from "#test/setup/louver/session.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const inDialog = Locator.inside(role("dialog"));
const name = label("Name", { exact: false });

const sdkKeys = "/projects/kiosk/settings?view=sdk-keys";

const leaveBeforeTheKey = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(button("New SDK key"));

  yield* app.type(name, "Checkout");

  yield* closeEarly(app, button("Create key"));

  yield* leaveFor("/profile");

  return app;
});

layer(browserAt(sdkKeys, { isSignedIn: true }), { buildPerTest: true })(
  "a secret that nobody saw",
  (it) => {
    it.effect("of an SDK key takes the key with it", () =>
      Effect.gen(function* () {
        const app = yield* leaveBeforeTheKey;

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/“Checkout”.+ Louver deleted it again/u))
          .toExist();

        yield* leaveFor(sdkKeys);

        yield* app.expect(role("row", { name: /Checkout/u })).toBeAbsent();

        yield* app.click(button("Close the message"));

        yield* app.expect(Locator.text(/^You left before/u)).toBeAbsent();
      })
    );

    it.effect("of an SDK key stays with it if the server is gone", () =>
      Effect.gen(function* () {
        const app = yield* leaveBeforeTheKey;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/“Checkout”.+ Delete it yourself/u))
          .toExist();
      })
    );
  }
);

layer(browserAt("/assistants", { isSignedIn: true }))(
  "the secret of a token that nobody saw",
  (it) => {
    it.effect("takes the token with it", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* app.click(button("Create token"));

        yield* app.type(name, "Nightly report");

        yield* closeEarly(app, button("Create token").pipe(inDialog));

        yield* leaveFor("/profile");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/“Nightly report”.+ deleted it again/u))
          .toExist();

        yield* leaveFor("/assistants");

        yield* app.expect(button("Delete: Nightly report")).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/users", { isSignedIn: true }))(
  "a link for a password that nobody saw",
  (it) => {
    it.effect("needs another one", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(button("Invite user"));

        yield* app.type(name, "Nora Lind");

        yield* app.type(label("Email", { exact: false }), "nora@kiosk.example");

        yield* closeEarly(app, button("Create link"));

        yield* leaveFor("/profile");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^You left before .+ Create another link/u))
          .toExist();
      })
    );
  }
);

const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

const removeInVain = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openUsers>
) {
  yield* app.click(button(`Actions for ${mira.name}`));

  yield* app.click(role("menuitem", { name: "Remove" }));

  yield* closeEarly(app, button("Remove"), { isLost: true });
});

const openAndRemove = Effect.tap(openUsers, removeInVain);

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "a change that did not work",
  (it) => {
    it.effect("shows on another page if the person left before", () =>
      Effect.gen(function* () {
        const app = yield* openAndRemove;

        yield* leaveFor("/profile");

        yield* app.expect(unsaved).toBeAbsent();

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* leaveFor("/users");

        yield* removeInVain(app);

        yield* leaveFor("/profile");

        yield* lateAnswer;

        yield* app.expect(unsaved).toHaveCount(1);
      })
    );

    it.effect("shows only on its page if the person is still there", () =>
      Effect.gen(function* () {
        const app = yield* openAndRemove;

        yield* lateAnswer;

        yield* app.expect(unsaved).toBeAbsent();
      })
    );

    it.effect("shows for a link after the person closed the question", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(button(`Actions for ${mira.name}`));

        yield* app.click(role("menuitem", { name: "Link for a new password" }));

        yield* closeEarly(app, button("Create link"), { isLost: true });

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* app.expect(role("dialog")).toBeAbsent();
      })
    );
  }
);

layer(
  browserAt("/assistants", {
    access: { tokens: [releaseToken] },
    isSignedIn: true,
  }),
  { buildPerTest: true }
)("the limits of a token that were not saved", (it) => {
  const access = button("Change what Release script can do: Read and change");
  const save = button("Save").pipe(inDialog);

  it.effect("show after the person closed the form", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(access);

      yield* closeEarly(app, save, { isLost: true });

      yield* lateAnswer;

      yield* app.expect(unsaved).toExist();

      yield* app.expect(role("dialog")).toBeAbsent();
    })
  );

  it.effect("do not replace the message about a secret", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const secret = Locator.text(/“Nightly report”.+ deleted it again/u);

      yield* app.click(button("Create token"));

      yield* app.type(name, "Nightly report");

      yield* closeEarly(app, button("Create token").pipe(inDialog));

      yield* app.click(access);

      yield* closeEarly(app, save, { isLost: true });

      yield* leaveFor("/profile");

      yield* lateAnswer;

      yield* app.expect(secret).toExist();

      yield* app.expect(unsaved).toExist();

      const closeSecret = Locator.make("the first button to close", (root) =>
        Arr.take(Locator.all(root, button("Close the message")), 1)
      );

      yield* app.click(closeSecret);

      yield* app.expect(secret).toBeAbsent();

      yield* app.expect(unsaved).toExist();
    })
  );
});

layer(browserAt("/projects/kiosk/segments", { isSignedIn: true }), {
  buildPerTest: true,
})("a new segment that was not saved", (it) => {
  const open = button("New segment");
  const save = button("Create segment");

  const createEarly = Effect.fnUntraced(function* (
    app: Effect.Success<typeof openApp>,
    segment: string,
    options: Parameters<typeof closeEarly>[2]
  ) {
    yield* app.click(open);

    yield* app.type(name, segment);

    yield* closeEarly(app, save, options);
  });

  it.effect.each([
    { isLost: true, segment: "Staff", why: "that got lost" },
    { isLost: false, segment: "Beta", why: "whose key was taken" },
  ])("$why shows after the person closed the form", ({ isLost, segment }) =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* createEarly(app, segment, { isLost });

      yield* lateAnswer;

      yield* app.expect(unsaved).toExist();

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("");

      yield* app.expect(save).toHaveAttribute("aria-disabled", false);
    })
  );

  it.effect.each([
    {
      isLost: true,
      problem:
        "Louver did not answer. It may have worked anyway, so check before you try again.",
      segment: "Staff",
    },
    {
      isLost: false,
      problem: "Another segment already has this key.",
      segment: "Beta",
    },
  ])(
    "shows only in the form if the person opened it again: $problem",
    ({ isLost, problem, segment }) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createEarly(app, segment, { isLost });

        yield* app.click(open);

        yield* lateAnswer;

        yield* app.expect(Locator.text(problem)).toExist();

        yield* app.expect(unsaved).toBeAbsent();
      })
  );
});

layer(browserAt("/projects/kiosk/segments/beta", { isSignedIn: true }), {
  buildPerTest: true,
})("a new name of a segment that was not saved", (it) => {
  const open = button("Edit details");
  const save = button("Save details");

  const rename = Effect.gen(function* () {
    const app = yield* openApp;

    yield* app.click(open);

    yield* app.type(name, "Night owls");

    yield* closeEarly(app, save, { isLost: true });

    return app;
  });

  it.effect("shows after the person closed the form", () =>
    Effect.gen(function* () {
      const app = yield* rename;

      yield* lateAnswer;

      yield* app.expect(unsaved).toExist();

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("Beta testers");

      yield* app.expect(save).toHaveAttribute("aria-disabled", false);
    })
  );

  it.effect("shows only in the form if the person opened it again", () =>
    Effect.gen(function* () {
      const app = yield* rename;

      yield* app.click(open);

      yield* lateAnswer;

      yield* app.expect(name).toHaveValue("Night owls");

      yield* app.expect(unsaved).toBeAbsent();
    })
  );
});

const withTwoFactor = browserAt("/profile", {
  isSignedIn: true,
  user: Struct.assign(lena, { twoFactorEnabled: true }),
});

layer(withTwoFactor)("new backup codes that nobody saw", (it) => {
  it.effect("are gone, and the person learns that", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const renew = button("New backup codes");

      yield* app.click(renew);

      yield* app.type(label("Current password").pipe(inDialog), passphrase);

      yield* closeEarly(app, renew.pipe(inDialog));

      yield* leaveFor("/assistants");

      yield* lateAnswer;

      yield* app
        .expect(Locator.text(/^You left before you saw your new backup codes/u))
        .toExist();
    })
  );
});
