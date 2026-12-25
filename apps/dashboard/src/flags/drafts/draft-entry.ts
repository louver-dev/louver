import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import {
  DraftSchema,
  DraftStep,
  changesIn,
  stepDraft,
} from "../../flag-config/draft.ts";

/** Why the server did not save a draft. After `conflict`, the page loads what somebody else saved. */
export const RefusalSchema = Schema.Literals([
  "conflict",
  "forbidden",
  "invalid",
  "missing",
  "unavailable",
]);

/** What happened to the last draft, for as long as the person can take it back or has to know it. */
export const Outcome = UiSchema.TaggedEnum({
  Discarded: { draft: DraftSchema },
  Refused: { refusal: RefusalSchema },
  Saved: { before: FlagConfigSchema, revision: Schema.Natural },
});

export const DraftEntrySchema = Schema.Struct({
  draft: Schema.Option(DraftSchema),
  isSaving: Schema.Boolean,
  outcome: Schema.Option(Outcome),
});

/** What the dashboard knows about the changes of a person in one environment of a flag. */
export type DraftEntry = typeof DraftEntrySchema.Type;

export const emptyEntry: DraftEntry = {
  draft: Option.none(),
  isSaving: false,
  outcome: Option.none(),
};

const isLocked = DraftStep.isAnyOf(["Discarded", "TookOver"]);

const isOver = (revision: number) =>
  Outcome.matchOrElse(
    {
      Refused: ({ refusal }) => refusal === "conflict",
      Saved: (saved) => saved.revision < revision,
    },
    () => false
  );

const outcomeAfter = (
  { draft, outcome }: DraftEntry,
  step: typeof DraftStep.Type
) =>
  DraftStep.matchOrElse(
    step,
    {
      Arrived: ({ current }) =>
        Option.filter(outcome, (known) => !isOver(current.revision)(known)),
      Discarded: () =>
        draft.pipe(
          Option.filter((discarded) => changesIn(discarded).isChanged),
          Option.map((discarded) => Outcome.Discarded({ draft: discarded }))
        ),
    },
    () => Option.none()
  );

/** Changes the draft. Nobody can discard it or take it over while the server saves it. */
export const stepEntry = (entry: DraftEntry, step: typeof DraftStep.Type) =>
  entry.isSaving && isLocked(step)
    ? entry
    : ({
        draft: stepDraft(entry.draft, step),
        isSaving: entry.isSaving,
        outcome: outcomeAfter(entry, step),
      } satisfies DraftEntry);
