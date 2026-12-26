import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { AnyEditSchema, anyConfig } from "../../setup/flag-config.ts";
import { EditOfOthersSchema, endOfSave } from "../../setup/save-draft.ts";
import {
  likeTheModel,
  recordAnything,
  recordByName,
} from "../../trace/record-draft.ts";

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

  it.effect("keeps an undo when the revision is faster than the answer", () => {
    const trace = recordByName(
      ...(["editRules", "save", "undoRules", "serve"] as const),
      ...(["startLoad", "finishLoad"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect(
    "keeps an undo when the answer is lost, and the save is not",
    () => {
      const trace = recordByName(
        ...(["editSwitch", "save", "undoSwitch", "giveUp"] as const),
        ...(["serveUnanswered", "startLoad", "finishLoad"] as const),
        ...(["save", "serve", "receive"] as const)
      );

      return Effect.promise(() =>
        expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
      );
    }
  );

  it.effect("keeps an undo when others save on top of a lost save", () => {
    const trace = recordByName(
      ...(["editSwitch", "save", "undoSwitch", "giveUp"] as const),
      ...(["serveUnanswered", "othersSaveRules"] as const),
      ...(["startLoad", "finishLoad", "takeOver", "save"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect("lets a discarded draft go when its save never arrives", () => {
    const trace = recordByName(
      ...(["editSwitch", "save", "giveUp", "discard"] as const),
      ...(["othersSaveRules", "othersSaveRules"] as const),
      ...(["startLoad", "finishLoad", "bringBack"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect("can save again after the sign-in", () => {
    const trace = recordByName(
      ...(["editRules", "save", "turnAway", "receive"] as const),
      ...(["leave", "comeBack", "save", "serve"] as const),
      ...(["receive", "startLoad", "finishLoad"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect("shows a newer revision after a late answer", () => {
    const trace = recordByName(
      ...(["editRules", "save", "serve", "othersSaveRules"] as const),
      ...(["startLoad", "finishLoad", "receive"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect("knows its save after a reload without an answer", () => {
    const trace = recordByName(
      ...(["editRules", "save", "serve", "giveUp"] as const),
      ...(["undoRules", "reload", "startLoad", "finishLoad"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect("ends a save of a flag that is gone", () => {
    const trace = recordByName(
      ...(["editRules", "save", "othersDelete"] as const),
      ...(["serve", "missFlag", "receive"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect("brings a draft back on top of a newer revision", () => {
    const trace = recordByName(
      ...(["editRules", "discard", "othersSaveSwitch"] as const),
      ...(["startLoad", "finishLoad", "bringBack"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect.prop(
    "follows the model, whatever happens",
    {
      picks: Schema.Array(Schema.Natural).check(
        Schema.isMinLength(60),
        Schema.isMaxLength(150)
      ),
    },
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnything(picks)).toConformTo(
          "spec/flag-drafts.spock",
          likeTheModel
        )
      ),
    { arbitrary: { concurrency: 8, runs: 40 }, timeout: 60_000 }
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
