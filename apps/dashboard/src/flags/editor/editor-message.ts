import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { RuleSegmentSchema } from "@louver/contracts/segment/by-key";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { CheckFieldSchema } from "#dashboard/flag-config/attributes/check-fields.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { DraftSchema } from "#dashboard/flag-config/draft.ts";
import { DraftPlaceSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { OwnerSchema } from "#dashboard/flag-config/drafts/owner.ts";
import { EditableConditionSchema } from "#dashboard/flag-config/editable/condition.ts";
import { KeySearchSchema } from "#dashboard/flag-config/targets/listed-keys.ts";
import { TargetSchema } from "#dashboard/flag-config/targets/targets.ts";

/** What a person can do in the editor. A `field` is the name of an input, unique in the editor. A submitted target has no `edit` while something is missing or wrong. `isOpen` says whether the list of suggestions of the field is open. The `next` of `PressedMoreKeys` is the name of the first button that appears. */
export const EditorMessage = UiSchema.TaggedEnum({
  AskedToComplete: {},
  ClearedKeySearch: { row: Schema.String },
  CompletedCreateRule: {
    condition: EditableConditionSchema,
    id: Schema.String,
  },
  EditedConfig: { edit: ConfigEdit },
  FoundOldAttributes: {},
  LeftField: { field: Schema.String, row: Schema.String },
  PressedAddCondition: {
    condition: EditableConditionSchema,
    index: Schema.Natural,
    rule: Schema.String,
  },
  PressedAddRule: { condition: EditableConditionSchema },
  PressedEnter: {},
  PressedMoreKeys: { next: Schema.String, row: Schema.String },
  PressedMoveRule: { rule: Schema.String, to: Schema.Natural },
  PressedRemoveCondition: { index: Schema.Natural, rule: Schema.String },
  PressedRemoveRule: { rule: Schema.String },
  PressedRemoveTarget: { key: Schema.String, kind: Schema.String },
  SearchedKeys: { query: Schema.String, row: Schema.String },
  SubmittedTarget: { edit: Schema.Option(ConfigEdit) },
  ToggledList: { field: Schema.String, isOpen: Schema.Boolean },
  ToggledRow: { names: Schema.Array(Schema.String) },
  ToggledTarget: {},
  TypedAttribute: {
    edit: ConfigEdit,
    field: Schema.String,
    isOpen: Schema.Boolean,
  },
  TypedTarget: { target: TargetSchema },
});

export const EditorModelSchema = Schema.Struct({
  /** What the person sees of long lists of keys, by the names of their rows. */
  keySearches: Schema.Record(Schema.String, KeySearchSchema),
  /** The fields that the person has left with a mistake, so that they say what is wrong. */
  left: Schema.Array(Schema.String),
  /** The control that gets the focus next: a field that is about to appear, or a button near one that goes away. */
  next: Schema.String,
  /** The field whose list of suggestions is open, or an empty text. */
  openList: Schema.String,
  /** The field of a condition that the person types in, or an empty text. */
  typing: Schema.String,
});

/** What the editor asks for. `EditedConfig` is a change for the draft, and `ChangedOpenRows` has the names of all rows whose fields are open now. */
export const EditorEvents = UiSchema.TaggedEnum({
  ChangedOpenRows: { open: Schema.Array(Schema.String) },
  EditedConfig: { edit: ConfigEdit },
});

const OpenRowsSchema = Schema.Struct({
  asked: Schema.Struct({ count: Schema.Natural, row: Schema.String }),
  open: Schema.Array(Schema.String),
});

/**
 * The rows of the editor whose fields are `open`, and the one that the person was `asked` to
 * complete. A new `count` asks for the same row once more. The page around the editor keeps them,
 * and assigns `answered` when the editor goes away, so that it does not ask again when it is back.
 */
export const OpenRows = {
  Schema: OpenRowsSchema,
  answered: { asked: { count: 0, row: "" } },
  /** Opens a row and asks the person to complete it. */
  ask: ({ asked, open }: typeof OpenRowsSchema.Type, row: string) => ({
    asked: { count: asked.count + 1, row },
    open: Arr.union(open, [row]),
  }),
  none: { asked: { count: 0, row: "" }, open: [] },
};

export const EditorPropsSchema = Schema.Struct({
  ...OpenRowsSchema.fields,
  current: CurrentConfigSchema,
  /** The row that decided about the answer for a person, to light it up. */
  decidingRow: Schema.Option(Schema.String),
  draft: Schema.Option(DraftSchema),
  flag: OwnerSchema,
  /** Whether the person is an owner of Louver, who can delete a key everywhere. */
  isOwner: Schema.Boolean,
  /** Where the configuration belongs. */
  place: DraftPlaceSchema,
  /** Where a flag finds segments for its rules. Without it, a rule cannot ask for one. */
  scope: Schema.optionalKey(
    Schema.Struct({
      env: EntityKeySchema,
      environmentId: EnvironmentIdSchema,
      /** The keys in the rules that belong to no segment any more. */
      goneSegments: Schema.Array(Schema.String),
      /** Whether the project has segments, or nobody knows yet. */
      hasSegments: Schema.Boolean,
      projectKey: EntityKeySchema,
    })
  ),
  /** The segments that the rules ask for, as far as they are loaded and still there. */
  segments: Schema.Array(RuleSegmentSchema),
  /** What the saved flag and its segments depend on, to suggest it beside what the draft has. */
  used: Schema.Array(CheckFieldSchema),
});
