import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { DraftSchema } from "../../flag-config/draft.ts";
import { EditableConditionSchema } from "../../flag-config/editable-condition.ts";
import { TargetSchema } from "../../flag-config/targets.ts";

const writtenShare = {
  place: Schema.Option(Schema.String),
  text: Schema.String,
  variant: Schema.String,
};

const writtenKind = {
  place: Schema.Option(Schema.String),
  text: Schema.String,
};

/** What a person can do in the editor. A `field` is the name of an input, unique in the editor. */
export const EditorMessage = UiSchema.TaggedEnum({
  Asked: { rule: Schema.String },
  CreatedRule: { condition: EditableConditionSchema, id: Schema.String },
  Edited: { edit: ConfigEdit },
  LeftField: { field: Schema.String },
  LeftKind: {},
  LeftShare: {},
  PressedAddCondition: {
    condition: EditableConditionSchema,
    index: Schema.Natural,
    rule: Schema.String,
  },
  PressedAddRule: { condition: EditableConditionSchema },
  PressedRemoveCondition: { index: Schema.Natural, rule: Schema.String },
  PressedRemoveRule: { rule: Schema.String },
  SubmittedTarget: {},
  ToggledRow: { row: Schema.String },
  ToggledTarget: {},
  TypedKind: writtenKind,
  TypedShare: writtenShare,
  TypedTarget: { target: TargetSchema },
});

export const EditorModelSchema = Schema.Struct({
  /** The field that gets the focus when it appears. */
  fresh: Schema.String,
  /** The fields that the person has left, so that they can show what they miss. */
  left: Schema.Array(Schema.String),
  /** The person or thing to add to the exceptions, while the form for it is open. */
  newTarget: Schema.Option(TargetSchema),
  /** The rule whose button "Add condition" can get the focus. */
  touchedRule: Schema.String,
  /** The kind that divides a distribution, while a person types it. */
  typedKind: Schema.Option(
    Schema.Struct({ ...writtenKind, hasLeft: Schema.Boolean })
  ),
  /** A share while a person types it. The text can be anything, so it is not in the draft yet. */
  typedShare: Schema.Option(
    Schema.Struct({ ...writtenShare, hasLeft: Schema.Boolean })
  ),
});

/**
 * What the editor asks for. `Edited` is a change for the draft, and `ToggledRow` opens or closes
 * the fields of a row. The row of a rule has the id of the rule.
 */
export const EditorEvents = UiSchema.TaggedEnum({
  Edited: { edit: ConfigEdit },
  ToggledRow: { row: Schema.String },
});

export const EditorPropsSchema = Schema.Struct({
  /** The unfinished rule to complete. A new `count` asks for the same rule once more. */
  asked: Schema.Struct({ count: Schema.Natural, rule: Schema.String }),
  current: CurrentConfigSchema,
  /** The row that decided about the answer for a person, to light it up. */
  decidingRow: Schema.Option(Schema.String),
  draft: Schema.Option(DraftSchema),
  flag: FlagOverviewSchema,
  open: Schema.Array(Schema.String),
  segments: Schema.Array(ProjectSegmentSchema),
});
