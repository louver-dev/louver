import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import {
  allProjects,
  connected,
  field,
  inDialog,
  named,
  ofClaude,
  ofRelease,
  save,
} from "#test/assistants/limits-choice.ts";
import { changeElsewhere } from "#test/setup/away.ts";
import { browserAt, comeBack, openAssistants } from "#test/setup/browser.ts";
import { bakery } from "#test/setup/kiosk.ts";
import {
  assistantOf,
  claudeTwice,
  releaseToken,
  tokenOf,
  withAccess,
} from "#test/setup/louver/access.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const saveWithoutList = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openAssistants>
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "late");

  yield* app.click(save);

  yield* Ref.set(mood, "gone");

  yield* lateAnswer;
});

const chooseKiosk = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openAssistants>
) {
  yield* app.change(allProjects, { checked: false });

  yield* app.change(named("Kiosk"), { checked: true });
});

layer(connected, { buildPerTest: true })("the form for limits", (it) => {
  it.effect("opens each form with the limits that were just saved", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;

      yield* app.click(ofRelease("Read and change"));

      yield* app.change(field("Read only"), { checked: true });

      yield* saveWithoutList(app);

      yield* app.click(ofClaude("1", "Read and change"));

      yield* app.expect(field("Read and change")).toBeChecked();

      yield* chooseKiosk(app);

      yield* saveWithoutList(app);

      yield* app.click(ofRelease("Read and change"));

      yield* app.expect(field("Read only")).toBeChecked();

      yield* app.expect(allProjects).toBeChecked();

      yield* chooseKiosk(app);

      yield* saveWithoutList(app);

      yield* app.click(ofClaude("1", "Read and change"));

      yield* app.expect(field("Read and change")).toBeChecked();

      yield* app.expect(named("Kiosk")).toBeChecked();

      yield* app.click(inDialog(button("Cancel")));

      yield* app.click(ofRelease("Read and change"));

      yield* app.expect(field("Read only")).toBeChecked();

      yield* app.expect(named("Kiosk")).toBeChecked();
    })
  );

  it.effect(
    "opens with the last save if the list still says what an earlier one saved",
    () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* app.click(ofRelease("Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* saveWithoutList(app);

        yield* app.click(ofRelease("Read and change"));

        yield* chooseKiosk(app);

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* comeBack;

        yield* app.expect(ofRelease("Read only")).toExist();

        yield* Ref.set(mood, "gone");

        yield* lateAnswer;

        yield* app.click(ofRelease("Read only"));

        yield* app.expect(named("Kiosk")).toBeChecked();
      })
  );

  it.effect(
    "opens with the last save if the clock of the browser is late",
    () =>
      Effect.gen(function* () {
        yield* TestClock.adjust("1 minute");

        const app = yield* openAssistants;

        yield* TestClock.setTime(0);

        yield* app.click(ofRelease("Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* saveWithoutList(app);

        yield* app.click(ofRelease("Read and change"));

        yield* app.expect(field("Read only")).toBeChecked();
      })
  );

  it.effect(
    "opens with what somebody else saved after that if the clock is late",
    () =>
      Effect.gen(function* () {
        yield* TestClock.adjust("1 minute");

        const app = yield* openAssistants;

        yield* TestClock.setTime(0);

        yield* app.click(ofRelease("Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* app.click(save);

        yield* app.expect(ofRelease("Read only")).toExist();

        yield* TestClock.adjust("20 seconds");

        yield* asSomebodyElse((louver) =>
          louver["accessTokens.limit"]({
            accessTokenId: releaseToken.id,
            limits: releaseToken.limits,
          })
        );

        yield* comeBack;

        yield* app.click(ofRelease("Read and change"));

        yield* app.expect(field("Read and change")).toBeChecked();
      })
  );

  it.effect("opens with the limits that somebody else saved after that", () =>
    Effect.gen(function* () {
      const app = yield* openAssistants;
      const mood = yield* ServerMood;

      yield* app.click(ofRelease("Read and change"));

      yield* app.change(field("Read only"), { checked: true });

      yield* saveWithoutList(app);

      yield* Ref.set(mood, "well");

      yield* changeElsewhere((louver) =>
        louver["accessTokens.limit"]({
          accessTokenId: releaseToken.id,
          limits: releaseToken.limits,
        })
      );

      yield* app.click(ofRelease("Read and change"));

      yield* app.expect(field("Read and change")).toBeChecked();
    })
  );

  it.effect(
    "opens with the limits of the list if the answer to a save comes after it",
    () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* app.click(ofClaude("1", "Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* app.change(allProjects, { checked: false });

        yield* app.change(named("Bakery"), { checked: true });

        yield* closeEarly(app, save);

        yield* app.click(ofClaude("2", "Read only, Kiosk"));

        yield* lateAnswer;

        yield* TestClock.adjust("20 seconds");

        yield* app.change(field("Read and change"), { checked: true });

        yield* Ref.set(mood, "behind");

        yield* app.click(save);

        yield* app.click(inDialog(button("Cancel")));

        yield* Ref.set(mood, "well");

        yield* asSomebodyElse((louver) =>
          louver["assistants.limit"]({
            assistantId: claudeTwice[1].id,
            limits: { projects: [bakery.id], readOnly: true },
          })
        );

        yield* comeBack;

        yield* app.expect(ofClaude("2", "Read only, Bakery")).toExist();

        yield* Ref.set(mood, "gone");

        yield* lateAnswer;

        yield* app.click(ofClaude("2", "Read only, Bakery"));

        yield* app.expect(field("Read only")).toBeChecked();
      })
  );
});

const readOnly = { projects: "all", readOnly: true } as const;

const ofThird = (name: string, access: string) =>
  button(`Change what ${name} can do: ${access}`);

for (const { limitElsewhere, name, search, text } of [
  {
    limitElsewhere: asSomebodyElse((louver) =>
      louver["assistants.limit"]({
        assistantId: assistantOf(3).id,
        limits: readOnly,
      })
    ),
    name: "Assistant 3",
    search: "Search assistants",
    text: "assistant 3",
  },
  {
    limitElsewhere: asSomebodyElse((louver) =>
      louver["accessTokens.limit"]({
        accessTokenId: tokenOf(3).id,
        limits: readOnly,
      })
    ),
    name: "Token 3",
    search: "Search tokens",
    text: "token 3",
  },
]) {
  const searchField = role("searchbox", { name: search });

  layer(browserAt("/assistants", withAccess({ assistants: 3, tokens: 3 })), {
    buildPerTest: true,
  })(`the limits of ${name}, which a search showed before`, (it) => {
    it.effect("open as they were saved beside older rows", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* TestClock.adjust("2 seconds");

        yield* app.type(searchField, text);

        yield* TestClock.adjust("2 seconds");

        yield* app.type(searchField, "");

        yield* TestClock.adjust("2 seconds");

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* app.click(save);

        yield* app.expect(ofThird(name, "Read only")).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(searchField, text);

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.expect(field("Read only")).toBeChecked();
      })
    );

    it.effect("open as they were saved last, after two saves", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* app.type(searchField, text);

        yield* TestClock.adjust("30 seconds");

        yield* app.type(searchField, "");

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* app.click(save);

        yield* app.click(ofThird(name, "Read only"));

        yield* chooseKiosk(app);

        yield* app.click(save);

        yield* app.expect(ofThird(name, "Read only, Kiosk")).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(searchField, text);

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.expect(named("Kiosk")).toBeChecked();
      })
    );

    it.effect("open as they were saved after a change in another tab", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* app.type(searchField, text);

        yield* limitElsewhere;

        yield* TestClock.adjust("30 seconds");

        yield* app.type(searchField, "");

        yield* app.click(ofThird(name, "Read only"));

        yield* chooseKiosk(app);

        yield* app.click(save);

        yield* app.expect(ofThird(name, "Read only, Kiosk")).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(searchField, text);

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.expect(named("Kiosk")).toBeChecked();
      })
    );

    it.effect("open as they were saved while the search loaded", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* closeEarly(app, save);

        yield* TestClock.adjust("2 seconds");

        yield* app.type(searchField, text);

        yield* app.type(searchField, "");

        yield* Ref.set(mood, "late");

        yield* lateAnswer;

        yield* app.type(searchField, text);

        yield* app.click(ofThird(name, "Read and change"));

        yield* app.expect(field("Read only")).toBeChecked();
      })
    );
  });
}
