import { layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { AccessTokenIdSchema } from "@louver/contracts/user/access-token";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import {
  connected,
  field,
  inDialog,
  ofClaude,
  ofRelease,
  save,
} from "#test/assistants/limits-choice.ts";
import { changeElsewhere } from "#test/setup/away.ts";
import { alert, browserAt, openAssistants } from "#test/setup/browser.ts";
import { arcadeOf, bakery, jonas, kiosk } from "#test/setup/kiosk.ts";
import { releaseToken } from "#test/setup/louver/access.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { withArcades } from "#test/setup/pages/project-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

layer(connected, { buildPerTest: true })("the access of an assistant", (it) => {
  it.effect("changes to fewer rights and projects", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(ofClaude("1", "Read and change"));

      yield* app.expect(field("Read and change")).toBeChecked();

      yield* app.change(field("Read only"), { checked: true });

      yield* app.change(field("All projects"), { checked: false });

      yield* app.click(save);

      yield* app.expect(Locator.text("Choose at least one project.")).toExist();

      yield* app.change(field("Kiosk"), { checked: true });

      yield* app.change(field("Bakery"), { checked: true });

      yield* app.click(save);

      yield* app.expect(HtmlLocator.role("dialog")).toBeAbsent();

      yield* app
        .expect(
          button("Change what Claude Code 1 can do: Read only, 2 projects")
        )
        .toExist();
    })
  );

  it.effect("stays as it is if the server does not answer", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const mood = yield* ServerMood;

      yield* app.click(
        button("Change what Release script can do: Read and change")
      );

      yield* app.change(field("Read only"), { checked: true });

      yield* Ref.set(mood, "gone");

      yield* app.click(save);

      yield* app
        .expect(inDialog(alert))
        .toHaveText(/^Louver did not answer\./u);

      yield* app.expect(Locator.text(/^Louver did not confirm/u)).toBeAbsent();

      yield* app.expect(field("Read only")).toBeChecked();
    })
  );

  it.effect(
    "keeps the form open when the answer to an earlier save comes",
    () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        const release = button(
          "Change what Release script can do: Read and change"
        );

        yield* app.click(release);

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.click(inDialog(button("Cancel")));

        yield* app.click(release);

        yield* app.change(field("Read only"), { checked: true });

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(field("Read only")).toBeChecked();
      })
  );

  it.effect.each([
    { isLost: false, notices: 0 },
    { isLost: true, notices: 1 },
  ])(
    "closes the form only with the answer for its own assistant, lost: $isLost",
    ({ isLost, notices }) =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        const mood = yield* ServerMood;

        yield* app.click(ofRelease("Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* closeEarly(app, save, { isLost });

        yield* TestClock.adjust("5 seconds");

        yield* app.click(ofClaude("1", "Read and change"));

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("6 seconds");

        yield* app.expect(field("Read and change")).toBeChecked();

        yield* app
          .expect(Locator.text(/^Louver did not confirm/u))
          .toHaveCount(notices);

        yield* app.expect(ofRelease("Read only")).toHaveCount(isLost ? 0 : 1);

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(save).toBeAbsent();
      })
  );

  it.effect("says that a token is gone if somebody deleted it meanwhile", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(ofRelease("Read and change"));

      yield* asSomebodyElse((louver) =>
        louver["accessTokens.delete"]({ accessTokenId: releaseToken.id })
      );

      yield* app.click(save);

      yield* app.expect(save).toBeAbsent();

      yield* app.expect(Locator.text("“Release script” is deleted.")).toExist();

      yield* app.expect(heading("Personal tokens")).toBeFocused();
    })
  );

  it.effect("keeps the form open when the answer to a removal comes", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      const disconnect = button("Disconnect").pipe(
        Locator.inside(HtmlLocator.role("alertdialog"))
      );

      yield* app.click(button("Disconnect: Claude Code 1"));

      yield* closeEarly(app, disconnect);

      yield* app.click(ofRelease("Read and change"));

      yield* lateAnswer;

      yield* app
        .expect(Locator.text("Claude Code 1 is disconnected."))
        .toExist();

      yield* app.expect(HtmlLocator.role("alertdialog")).toBeAbsent();

      yield* app.expect(field("Read and change")).toBeChecked();
    })
  );

  it.effect("stays open when the token is deleted elsewhere", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(ofRelease("Read and change"));

      yield* changeElsewhere((louver) =>
        louver["accessTokens.delete"]({ accessTokenId: releaseToken.id })
      );

      yield* app.expect(ofRelease("Read and change")).toBeAbsent();

      yield* app.expect(field("Read and change")).toBeChecked();

      yield* app.click(inDialog(button("Cancel")));

      yield* app.expect(heading("Personal tokens")).toBeFocused();
    })
  );
});

const secondKiosk = Struct.assign(bakery, {
  key: EntityKeySchema.make("kiosk-2"),
  name: kiosk.name,
});

const secondToken = Struct.assign(releaseToken, {
  id: AccessTokenIdSchema.make("019c0000-0000-7000-8000-000000000203"),
  lastCharacters: "p2Wd",
  limits: { projects: [secondKiosk.id], readOnly: true } as const,
});

const sameNames = browserAt("/assistants", {
  access: { tokens: [releaseToken, secondToken] },
  isSignedIn: true,
  projects: [kiosk, secondKiosk],
});

layer(sameNames, { buildPerTest: true })(
  "tokens and projects with the same name",
  (it) => {
    it.effect("have labels that tell them apart", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* app.expect(button("Delete: Release script (…x7Kq)")).toExist();

        yield* app.click(
          button(
            "Change what Release script (…p2Wd) can do: Read only, Kiosk (kiosk-2)"
          )
        );

        yield* app.expect(field("Read only")).toBeChecked();

        yield* app.expect(field("All projects")).toBeChecked(false);

        yield* app.expect(field("Kiosk (kiosk)")).toBeChecked(false);

        yield* app.expect(field("Kiosk (kiosk-2)")).toBeChecked();
      })
    );
  }
);

const firstArcade = inDialog(
  HtmlLocator.role("checkbox", { name: "Arcade 1 arcade-1" })
);

const twoProjects = browserAt("/assistants", {
  ...withArcades(12),
  access: {
    tokens: [
      Struct.assign(releaseToken, {
        limits: {
          projects: [arcadeOf(1).id, kiosk.id],
          readOnly: true,
        } as const,
      }),
    ],
  },
  members: Arr.filter(
    withArcades(12).members,
    ({ projectId }) => projectId !== kiosk.id
  ),
});

layer(twoProjects, { buildPerTest: true })(
  "a token for a project that the person cannot see",
  (it) => {
    it.effect("says how many projects it keeps besides", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* app.click(
          button("Change what Release script can do: Read only, Arcade 1")
        );

        yield* app.expect(firstArcade).toBeChecked();

        yield* app
          .expect(
            inDialog(
              Locator.text(
                "One chosen project is not visible to you at the moment."
              )
            )
          )
          .toExist();

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);
      })
    );

    it.effect("waits for a new list after the last one did not load", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* ServerMood.pipe(
          Effect.flatMap((mood) => Ref.set(mood, "listless"))
        );

        yield* changeElsewhere((louver) =>
          louver["members.set"]({
            projectId: kiosk.id,
            role: "editor",
            userId: jonas.id,
          })
        );

        yield* app.click(
          button("Change what Release script can do: Read only, 2 projects")
        );

        yield* app
          .expect(inDialog(alert))
          .toHaveText("Your projects did not load.");

        yield* app.expect(save).toHaveAttribute("aria-disabled", "true");

        yield* ServerMood.pipe(Effect.flatMap((mood) => Ref.set(mood, "well")));

        yield* app.click(inDialog(button("Try again")));

        yield* app.expect(field("Kiosk")).toBeChecked();

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);
      })
    );
  }
);

const noProjects = browserAt("/assistants", {
  access: { tokens: [releaseToken] },
  isSignedIn: true,
  projects: [],
});

layer(noProjects, { buildPerTest: true })("a user without projects", (it) => {
  it.effect("chooses only between reading and changing", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(
        button("Change what Release script can do: Read and change")
      );

      yield* app.expect(field("Read only")).toExist();

      yield* app.expect(field("All projects")).toBeAbsent();
    })
  );
});
