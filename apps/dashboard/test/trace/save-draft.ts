import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { editable, finish } from "#dashboard/flag-config/editable/config.ts";
import {
  alignedInKinds,
  targetsOf,
} from "#dashboard/flag-config/targets/lists.ts";
import { idOfTarget } from "#dashboard/flag-config/targets/targets.ts";
import { editAll, editedFlag } from "#test/setup/flag-config.ts";

const { AddedRule, AddedTargets, MovedRule } = ConfigEdit.cases;

/** Any edit with which others add something of their own. */
export const EditOfOthersSchema = Schema.Union([
  AddedRule.mapFields((fields) => ({ ...fields, id: Schema.Literal("r5") })),
  AddedTargets.mapFields((fields) => ({
    ...fields,
    keys: Schema.Tuple([Schema.Literal("dan")]),
    kind: Schema.Literals(["organization", "user"]),
  })),
  MovedRule.mapFields((fields) => ({
    ...fields,
    rule: Schema.Literal("r5"),
    to: Schema.Literals([0, 1, 2]),
  })),
]);

export interface SaveSteps {
  readonly base: FlagConfig;
  /** What the person changes while the save runs, after they turned the order of all rules and exceptions around. */
  readonly edits: readonly (typeof ConfigEdit.Type)[];
  /** What others change after the save. */
  readonly editsOfOthers: readonly (typeof EditOfOthersSchema.Type)[];
  readonly sent: FlagConfig;
}

const editDuringSave = ({ base, edits, sent }: SaveSteps) => {
  const edit = (entry: DraftEntry, next: typeof ConfigEdit.Type) =>
    stepEntry(entry, DraftStep.Edited({ edit: next, flag: editedFlag }), {
      config: base,
      revision: 1,
    });

  const turned = {
    ...sent,
    rules: Arr.reverse(sent.rules),
    targets: Arr.reverse(sent.targets),
  };

  return startSave(
    edit(emptyEntry, ConfigEdit.Replaced({ config: sent }))
  ).pipe(
    Option.map(({ entry, request }) => {
      const start: DraftEntry = edit(
        entry,
        ConfigEdit.Replaced({ config: turned })
      );

      return {
        request,
        running: Arr.reduce(edits, start, (known, next) => edit(known, next)),
      };
    })
  );
};

/**
 * What a person has in the end who changes a draft during a save, and then puts it on top of what
 * others saved. Without an answer, the page does not know whether the server saved the draft.
 */
export const endOfSave = (
  steps: SaveSteps,
  { isAnswered, isSaved }: Record<"isAnswered" | "isSaved", boolean>
) => {
  const { base, editsOfOthers, sent } = steps;
  const saved = isSaved ? sent : base;

  const newest = {
    config: finish(editAll(saved, editsOfOthers), saved),
    revision: 3,
  };

  const known = isSaved
    ? SaveAnswer.Saved({ result: { config: sent, revision: 2 } })
    : SaveAnswer.Refused({ refusal: "conflict" });

  const answer = isAnswered
    ? known
    : SaveAnswer.Refused({ refusal: "unavailable" });

  return Option.map(editDuringSave(steps), ({ request, running }) => {
    const seen = stepEntry(
      answerSave(running, request, answer),
      DraftStep.Looked(),
      newest
    );

    const { draft } = stepEntry(seen, DraftStep.TookOver(), newest);

    const config = Option.match(draft, {
      onNone: () => editable(newest.config),
      onSome: (kept) => kept.config,
    });

    const targets = targetsOf(config);

    return {
      ...config,
      hasDraft: Option.isSome(seen.draft),
      targets: alignedInKinds(
        targets,
        Arr.sortWith(targets, idOfTarget, Order.String)
      ),
    };
  });
};
