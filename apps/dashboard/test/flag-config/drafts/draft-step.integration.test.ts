import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";

import { AnyEditSchema, anyConfig } from "../../setup/flag-config.ts";
import { EditOfOthersSchema, endOfSave } from "../../setup/save-draft.ts";
import {
  likeTheModel,
  recordAnything,
  recordByName,
} from "../../trace/record-draft.ts";
import type { Step } from "../../trace/record-draft.ts";
import { fewRuns } from "../../trace/record-world.ts";

const stories = {
  "keeps an undo when the revision is faster than the answer": [
    "editRules",
    "save",
    "undoRules",
    "serve",
    "startLoad",
    "finishLoad",
  ],
  "keeps an undo when the answer is lost, and the save is not": [
    "editSwitch",
    "save",
    "undoSwitch",
    "giveUp",
    "serveUnanswered",
    "startLoad",
    "finishLoad",
    "save",
    "serve",
    "receive",
  ],
  "keeps an undo when others save on top of a lost save": [
    "editSwitch",
    "save",
    "undoSwitch",
    "giveUp",
    "serveUnanswered",
    "othersSaveRules",
    "startLoad",
    "finishLoad",
    "takeOver",
    "save",
  ],
  "lets a discarded draft go when its save never arrives": [
    "editSwitch",
    "save",
    "giveUp",
    "discard",
    "othersSaveRules",
    "othersSaveRules",
    "startLoad",
    "finishLoad",
    "bringBack",
  ],
  "can save again after the sign-in": [
    "editRules",
    "save",
    "turnAway",
    "receive",
    "leave",
    "comeBack",
    "save",
    "serve",
    "receive",
    "startLoad",
    "finishLoad",
  ],
  "shows a newer revision after a late answer": [
    "editRules",
    "save",
    "serve",
    "othersSaveRules",
    "startLoad",
    "finishLoad",
    "receive",
  ],
  "knows its save after a reload without an answer": [
    "editRules",
    "save",
    "serve",
    "giveUp",
    "undoRules",
    "reload",
    "startLoad",
    "finishLoad",
  ],
  "ends a save of a flag that is gone": [
    "editRules",
    "save",
    "othersDelete",
    "serve",
    "missFlag",
    "receive",
  ],
  "brings a draft back on top of a newer revision": [
    "editRules",
    "discard",
    "othersSaveSwitch",
    "startLoad",
    "finishLoad",
    "bringBack",
  ],
} satisfies Record<string, readonly Step[]>;

const followsTheModel = (steps: readonly Step[], options = likeTheModel) =>
  Effect.promise(() =>
    expect(recordByName(...steps)).toConformTo(
      "spec/flag-drafts.spock",
      options
    )
  );

describe("a step of a draft", () => {
  it.effect("follows the model, with every kind of step", () => {
    const trace = recordByName(
      ...(["editRules", "editSwitch", "undoSwitch", "save"] as const),
      ...(["startLoad", "loseLoad", "giveUp", "serveUnanswered"] as const),
      ...(["save", "serve", "receive", "startLoad", "finishLoad"] as const),
      ...(["othersSaveRules", "editSwitch", "startLoad"] as const),
      ...(["finishLoad", "takeOver", "discard", "bringBack"] as const),
      ...([
        "editRules",
        "save",
        "turnAway",
        "receive",
        "leave",
        "comeBack",
        "reload",
      ] as const),
      ...(["missFlag", "findFlag", "othersDelete", "missFlag"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", {
        ...likeTheModel,
        requireAllActions: true,
      })
    );
  });

  it.effect.each(Rec.toEntries(stories))("%s", ([, steps]) =>
    followsTheModel(steps)
  );

  it.effect.prop(
    "follows the model, whatever happens",
    {
      picks: Schema.Array(Schema.Natural).check(
        Schema.isMinLength(240),
        Schema.isMaxLength(480)
      ),
    },
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnything(picks)).toConformTo(
          "spec/flag-drafts.spock",
          likeTheModel
        )
      ),
    fewRuns
  );

  it.effect.prop(
    "ends the same without an answer, whether the save arrived or not",
    {
      base: anyConfig,
      edits: Schema.Array(AnyEditSchema),
      editsOfOthers: Schema.Array(EditOfOthersSchema),
      isSaved: Schema.Boolean,
      sent: anyConfig,
    },
    ({ isSaved, ...steps }) =>
      Effect.sync(() => {
        expect(endOfSave(steps, { isAnswered: false, isSaved })).toStrictEqual(
          endOfSave(steps, { isAnswered: true, isSaved })
        );
      }),
    { arbitrary: { runs: 300 } }
  );
});
