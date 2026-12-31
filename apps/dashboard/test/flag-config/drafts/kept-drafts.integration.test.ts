import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Rec from "effect/Record";

import {
  likeTheTabs,
  playSaving,
  recordAnySaving,
  recordSaving,
  writesAfterOldTab,
} from "#test/trace/record-saving.ts";
import type { SavingStep } from "#test/trace/record-saving.ts";
import { fewRuns, manyPicks } from "#test/trace/record-world.ts";
import {
  likeTheBrowser,
  recordAnyTabs,
  recordTabs,
} from "#test/trace/tabs/record-tabs.ts";

const waysToWrite = {
  "one tab saves and leaves, and the other one changes the flag": [
    ...(["editLeftRules", "saveLeft", "leaveLeft", "serveLeft"] as const),
    ...(["loadRight", "editRightSwitch"] as const),
  ],
  "one tab saves and changes more, and the other one has the new revision": [
    ...(["editLeftRules", "saveLeft", "editLeftSwitch"] as const),
    ...(["serveLeft", "loadRight"] as const),
  ],
  "one tab saves and leaves, and then the other one opens the flag": [
    ...(["leaveRight", "editLeftRules", "saveLeft", "leaveLeft"] as const),
    ...(["serveLeft", "loadRight", "editRightSwitch"] as const),
  ],
  "both tabs save": [
    ...(["editLeftRules", "saveLeft", "editLeftSwitch"] as const),
    "saveRight",
  ],
} satisfies Record<string, readonly SavingStep[]>;

const stories = {
  "starts a new draft without the save of the last one": [
    ...(["editLeftRules", "saveLeft", "serveLeft", "hearRight"] as const),
    ...(["loadRight", "hearLeft", "editLeftSwitch", "hearRight"] as const),
    ...(["loadLeft", "takeOverLeft"] as const),
  ],
  "starts a new draft without the save that got no answer": [
    ...(["editLeftRules", "saveLeft", "serveLeft", "hearRight"] as const),
    ...(["loadRight", "hearLeft", "giveUpLeft", "editLeftSwitch"] as const),
    ...(["hearRight", "loadLeft"] as const),
  ],
  "lets an old save go that the browser does not know": [
    ...(["editLeftRules", "saveLeft", "hearRight", "saveRight"] as const),
    ...(["editRightRules", "serveRight", "receiveRight"] as const),
    ...(["hearLeft", "editLeftRules", "hearRight"] as const),
    ...(["editRightSwitch", "hearLeft"] as const),
  ],
  "counts the same save of both tabs twice": [
    ...(["editLeftRules", "saveLeft", "hearRight", "saveRight"] as const),
    ...(["hearLeft", "editLeftRules", "serveRight", "serveLeft"] as const),
    ...(["receiveLeft", "hearRight", "loadRight"] as const),
  ],
  "keeps a later save when the answer to the first one comes": [
    ...(["editLeftRules", "saveLeft", "editLeftRules"] as const),
    ...(["serveLeft", "hearRight", "loadRight", "saveRight"] as const),
    ...(["hearLeft", "editLeftRules", "receiveLeft", "serveRight"] as const),
  ],
  "tells the answer to an old save from the answer to a newer one": [
    ...(["editLeftRules", "saveLeft", "serveLeft", "hearRight"] as const),
    ...(["loadRight", "hearLeft", "editLeftSwitch", "saveLeft"] as const),
    ...(["receiveLateLeft", "hearRight", "serveLeft", "receiveLeft"] as const),
  ],
} satisfies Record<string, readonly SavingStep[]>;

const followsTheModel = ([, steps]: readonly [string, readonly SavingStep[]]) =>
  Effect.promise(() =>
    expect(recordSaving(...steps)).toConformTo(
      "spec/drafts-in-tabs.spock",
      likeTheTabs
    )
  );

describe("the drafts in a browser with two tabs", () => {
  it.effect("follow the model, with every kind of step", () => {
    const trace = recordTabs(
      ...(["signInLeftAnn", "editLeftRules", "openRight"] as const),
      ...(["editRightSwitch", "hearLeft", "finishLeft", "hearRight"] as const),
      ...(["editRightRules", "othersDelete", "checkRight"] as const),
      ...(["markAnn", "hearLeft", "othersRestore", "checkRight"] as const),
      ...([
        "closeRight",
        "endSession",
        "signInRightBob",
        "turnAwayLeft",
      ] as const),
      ...(["editRightRules", "signOutRight", "stayRight"] as const),
      ...(["signOutRight", "leaveRight"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/stored-drafts.spock", {
        ...likeTheBrowser,
        requireAllActions: true,
      })
    );
  });

  it.effect("stay when another tab changes them during a sign-out", () => {
    const trace = recordTabs(
      ...(["signInLeftAnn", "openRight", "editLeftRules"] as const),
      ...(["hearRight", "signOutLeft", "editRightSwitch"] as const),
      ...(["leaveLeft", "signInLeftAnn"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/stored-drafts.spock", likeTheBrowser)
    );
  });

  it.effect(
    "go away when another tab makes them again during a sign-out",
    () => {
      const trace = recordTabs(
        ...(["signInLeftAnn", "openRight", "editLeftRules"] as const),
        ...(["hearRight", "signOutLeft", "finishRight"] as const),
        ...(["editRightRules", "leaveLeft", "signInLeftAnn"] as const)
      );

      return Effect.promise(() =>
        expect(trace).toConformTo("spec/stored-drafts.spock", likeTheBrowser)
      );
    }
  );

  it.effect("count again when another tab changes one of a gone flag", () => {
    const trace = recordTabs(
      ...(["signInLeftAnn", "openRight", "editLeftRules"] as const),
      ...(["hearRight", "othersDelete", "checkRight"] as const),
      ...(["editLeftSwitch", "hearRight", "checkRight"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/stored-drafts.spock", likeTheBrowser)
    );
  });

  it.effect.prop(
    "follow the model, whatever happens",
    manyPicks,
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnyTabs(picks)).toConformTo(
          "spec/stored-drafts.spock",
          likeTheBrowser
        )
      ),
    fewRuns
  );
});

describe("the drafts in two tabs during a save", () => {
  it.each(Rec.toEntries(waysToWrite))(
    "become quiet and the same when %s",
    (_way, steps) => {
      const shown = { hasRule: true, isOn: true };
      const { writes, ...tabs } = playSaving(...steps);

      expect(tabs).toStrictEqual({ left: shown, right: shown });

      expect(writes).toBeLessThanOrEqual(steps.length);
    }
  );

  it("write nothing when the browser still lists a save that is over", () => {
    const steps =
      waysToWrite[
        "one tab saves and changes more, and the other one has the new revision"
      ];

    expect(writesAfterOldTab(...steps)).toBe(0);
  });

  it.effect("follow the model, with every kind of step", () => {
    const trace = recordSaving(
      ...(["editLeftRules", "saveLeft", "giveUpLeft", "hearRight"] as const),
      ...(["serveLate", "loadRight", "hearLeft", "loadLeft"] as const),
      ...(["editLeftSwitch", "hearRight", "discardRight"] as const),
      ...(["hearLeft", "editRightSwitch", "saveRight", "serveRight"] as const),
      ...(["hearLeft", "receiveRight", "hearLeft", "leaveRight"] as const),
      ...(["editLeftRules", "loadLeft", "takeOverLeft", "saveLeft"] as const),
      ...(["serveLeft", "loadLeft", "receiveLateLeft"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/drafts-in-tabs.spock", {
        ...likeTheTabs,
        requireAllActions: true,
      })
    );
  });

  it.effect.each(Rec.toEntries(stories))("%s", followsTheModel);

  it.effect.prop(
    "follow the model, whatever happens",
    manyPicks,
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnySaving(picks)).toConformTo(
          "spec/drafts-in-tabs.spock",
          likeTheTabs
        )
      ),
    fewRuns
  );
});
