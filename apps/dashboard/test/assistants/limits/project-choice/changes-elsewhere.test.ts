import { layer } from "@effect/vitest";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import {
  allProjects,
  atStart,
  change,
  count,
  hiddenNote,
  inDialog,
  named,
  openChoice,
  save,
  search,
} from "#test/assistants/limits-choice.ts";
import { changeElsewhere } from "#test/setup/away.ts";
import { openApp } from "#test/setup/browser.ts";
import { arcadeOf, jonas, kiosk } from "#test/setup/kiosk.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { role } = HtmlLocator;

const loseKiosk = changeElsewhere((louver) =>
  louver["members.remove"]({ projectId: kiosk.id, userId: jonas.id })
);

const roleIn = ({ id }: typeof ProjectSchema.Type) =>
  ({ projectId: id, role: "editor", userId: jonas.id }) as const;

layer(atStart(12, { chosen: [arcadeOf(1), kiosk] }), { buildPerTest: true })(
  "a chosen project that somebody takes away while the form is open",
  (it) => {
    it.effect("counts as one that the person cannot see", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(change("2 projects"));

        yield* app.expect(count("2 projects chosen")).toExist();

        yield* loseKiosk;

        yield* app.expect(hiddenNote).toExist();

        yield* app.expect(count("2 projects chosen")).toExist();

        yield* app.change(named("Arcade 1"), { checked: false });

        yield* app.click(save);

        yield* app
          .expect(Locator.text("Choose at least one project."))
          .toExist();
      })
    );
  }
);

layer(atStart(12, { chosen: [arcadeOf(1), kiosk] }), { buildPerTest: true })(
  "a project that somebody takes away after the person unticked it",
  (it) => {
    it.effect("leaves the others as they are", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(change("2 projects"));

        yield* app.change(named("Kiosk"), { checked: false });

        yield* loseKiosk;

        yield* app.expect(count("One project chosen")).toExist();

        yield* app.expect(hiddenNote).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(save).toBeAbsent();

        yield* app.expect(change("Arcade 1")).toExist();
      })
    );
  }
);

layer(atStart(12), { buildPerTest: true })(
  "a project that somebody takes away after the person ticked it",
  (it) => {
    it.effect("is not enough for a new token", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Create token"));

        yield* app.change(allProjects, { checked: false });

        yield* app.change(named("Kiosk"), { checked: true });

        yield* loseKiosk;

        yield* app.expect(hiddenNote).toExist();

        yield* app.type(HtmlLocator.label("Name", { exact: false }), "Report");

        yield* app.click(inDialog(button("Create token")));

        yield* app
          .expect(Locator.text("Choose at least one project."))
          .toExist();
      })
    );
  }
);

layer(atStart(12, { chosen: [arcadeOf(1), kiosk], hidden: [kiosk] }), {
  buildPerTest: true,
})("a chosen project that somebody gives back while the form is open", (it) => {
  it.effect("is enough on its own", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(change("Arcade 1"));

      yield* changeElsewhere((louver) => louver["members.set"](roleIn(kiosk)));

      yield* app.change(named("Arcade 1"), { checked: false });

      yield* app.expect(count("One project chosen")).toExist();

      yield* app.click(save);

      yield* app.expect(change("Kiosk")).toExist();
    })
  );
});

layer(atStart(10, { hidden: [arcadeOf(10)] }), { buildPerTest: true })(
  "a form that is open when the person gets an eleventh project",
  (it) => {
    it.effect("keeps what is chosen, and has a search", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;

        yield* app.expect(search).toBeAbsent();

        yield* app.change(inDialog(role("checkbox", { name: "Arcade 3" })), {
          checked: true,
        });

        yield* changeElsewhere((louver) =>
          louver["members.set"](roleIn(arcadeOf(10)))
        );

        yield* app.expect(search).toExist();

        yield* app.expect(named("Arcade 3")).toBeChecked();

        yield* app.click(save);

        yield* app.expect(change("2 projects")).toExist();
      })
    );
  }
);
