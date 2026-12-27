import { layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { AccessTokenIdSchema } from "@louver/contracts/user/access-token";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openAssistants } from "../../setup/browser.ts";
import { bakery, kiosk } from "../../setup/kiosk.ts";
import { claudeTwice, releaseToken } from "../../setup/louver/access.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const dialog = HtmlLocator.role("dialog");
const inDialog = Locator.inside(dialog);
const save = inDialog(button("Save"));

const field = (label: string) =>
  inDialog(HtmlLocator.label(label, { exact: false }));

const connected = browserAt("/assistants", {
  access: { assistants: claudeTwice, tokens: [releaseToken] },
  isSignedIn: true,
  projects: [kiosk, bakery],
});

layer(connected, { buildPerTest: true })("the access of an assistant", (it) => {
  it.effect("changes to fewer rights and projects", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(
        button("Change what Claude Code 1 can do: Read and change")
      );

      yield* app.expect(field("Read and change")).toBeChecked();

      yield* app.change(field("Read only"), { checked: true });

      yield* app.change(field("All projects"), { checked: false });

      yield* app.click(save);

      yield* app.expect(Locator.text("Choose at least one project.")).toExist();

      yield* app.change(field("Kiosk"), { checked: true });

      yield* app.change(field("Bakery"), { checked: true });

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app
        .expect(
          button("Change what Claude Code 1 can do: Read only, 2 projects")
        )
        .toExist();
    })
  );

  it.effect("starts with what the assistant can do now", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(
        button("Change what Claude Code 2 can do: Read only, Kiosk")
      );

      yield* app.expect(field("Read only")).toBeChecked();

      yield* app.expect(field("All projects")).toBeChecked(false);

      yield* app.expect(field("Kiosk")).toBeChecked();

      yield* app.expect(field("Bakery")).toBeChecked(false);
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
        .expect(inDialog(HtmlLocator.role("alert")))
        .toHaveText(/^Louver did not answer\./u);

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

        yield* app.expect(field("Kiosk (kiosk)")).toBeChecked(false);

        yield* app.expect(field("Kiosk (kiosk-2)")).toBeChecked();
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
