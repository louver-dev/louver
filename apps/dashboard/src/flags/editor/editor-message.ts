import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { ProjectSegmentSchema } from "@louver/contracts/segment/segment";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { DraftSchema } from "../../flag-config/draft.ts";
import { EditableConditionSchema } from "../../flag-config/editable/condition.ts";
import { TargetSchema } from "../../flag-config/targets/targets.ts";

/** What a person can do in the editor. A `field` is the name of an input, unique in the editor. */
export const EditorMessage = UiSchema.TaggedEnum({
  Asked: { row: Schema.String },
  CreatedRule: { condition: EditableConditionSchema, id: Schema.String },
  Edited: { edit: ConfigEdit },
  LeftField: { field: Schema.String, row: Schema.String },
  PressedAddCondition: {
    condition: EditableConditionSchema,
    index: Schema.Natural,
    rule: Schema.String,
  },
  PressedAddRule: { condition: EditableConditionSchema },
  PressedMoveRule: { rule: Schema.String, to: Schema.Natural },
  PressedRemoveCondition: { index: Schema.Natural, rule: Schema.String },
  PressedRemoveRule: { rule: Schema.String },
  PressedRemoveTarget: { key: Schema.String, kind: Schema.String },
  SubmittedTarget: {},
  ToggledRow: { names: Schema.Array(Schema.String) },
  ToggledTarget: {},
  TypedTarget: { target: TargetSchema },
});

export const EditorModelSchema = Schema.Struct({
  /** The fields that the person has left with a mistake, so that they say what is wrong. */
  left: Schema.Array(Schema.String),
  /** The person or thing to add to the exceptions, while the form for it is open. */
  newTarget: Schema.Option(TargetSchema),
  /** The control that gets the focus next: a field that is about to appear, or a button near one that goes away. */
  next: Schema.String,
});

/** What the editor asks for. `Edited` is a change for the draft, and `ChangedOpen` has the names of all rows whose fields are open now. */
export const EditorEvents = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Array(Schema.String) },
  Edited: { edit: ConfigEdit },
});

export const EditorPropsSchema = Schema.Struct({
  /** The row to complete. A new `count` asks for the same row once more. */
  asked: Schema.Struct({ count: Schema.Natural, row: Schema.String }),
  current: CurrentConfigSchema,
  /** The row that decided about the answer for a person, to light it up. */
  decidingRow: Schema.Option(Schema.String),
  draft: Schema.Option(DraftSchema),
  flag: FlagOverviewSchema,
  /** The names of the rows whose fields are open. */
  open: Schema.Array(Schema.String),
  segments: Schema.Array(ProjectSegmentSchema),
});
