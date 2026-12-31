import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { DraftSchema, changesIn } from "#dashboard/flag-config/draft.ts";

/** Why the server did not save a draft. After `conflict`, the page loads what somebody else saved. */
export const RefusalSchema = Schema.Literals([
  "conflict",
  "forbidden",
  "invalid",
  "missing",
  "signedOut",
  "tooLarge",
  "unavailable",
]);

/** What happened to the last draft, for as long as the person can take it back or has to know it. */
export const Outcome = UiSchema.TaggedEnum({
  Discarded: { draft: DraftSchema },
  Refused: { refusal: RefusalSchema },
  Saved: { before: FlagConfigSchema, revision: Schema.Natural },
});

const SaveSchema = Schema.Struct({
  before: FlagConfigSchema,
  result: CurrentConfigSchema,
});

export const DraftEntrySchema = Schema.Struct({
  /** How often the tab has stopped believing that the place is gone, because another tab changed the draft. */
  doubts: Schema.Natural,
  draft: Schema.Option(DraftSchema),
  flagKey: Schema.String,
  /** Whether the server has told this tab that the flag or the segment is gone, or its environment. */
  isMissing: Schema.Boolean,
  /** The newest revision that a page has loaded. */
  newest: Schema.Option(CurrentConfigSchema),
  outcome: Schema.Option(Outcome),
  /** The save that the person waits for. */
  running: Schema.Option(SaveSchema),
  /** Saves whose answer never came. The server can still save each of them, or has done it. */
  unanswered: Schema.Array(SaveSchema),
});

/**
 * What the dashboard knows about the changes of a person in one environment of a flag. How it
 * changes is described and checked in `spec/flag-drafts.spock`.
 */
export type DraftEntry = typeof DraftEntrySchema.Type;

export const emptyEntry: DraftEntry = {
  doubts: 0,
  draft: Option.none(),
  flagKey: "",
  isMissing: false,
  newest: Option.none(),
  outcome: Option.none(),
  running: Option.none(),
  unanswered: [],
};

/** Whether the person changed something and did not save it. */
export const isUnsaved = ({ draft }: DraftEntry) =>
  Option.exists(draft, (known) => changesIn(known).isChanged);
