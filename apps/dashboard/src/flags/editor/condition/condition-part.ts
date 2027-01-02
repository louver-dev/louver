import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import {
  conditionField,
  partOfGap,
} from "#dashboard/flag-config/editable/broken-fields.ts";
import type { ConditionPart } from "#dashboard/flag-config/editable/broken-fields.ts";
import { gapOf } from "#dashboard/flag-config/editable/condition.ts";
import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import { ruleRow } from "#dashboard/flag-config/rows.ts";
import { EditorMessage } from "#dashboard/flags/editor/editor-message.ts";
import type { EditorView } from "#dashboard/flags/editor/editor-view.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

/** A condition and its place in a rule. */
export interface ConditionOptions<C extends EditableCondition> {
  readonly condition: C;
  readonly index: number;
  readonly rule: string;
}

/** The change that puts another condition into the same place. `typed` is the field that the person types in. Leave it out if they picked something, and "undo" takes back only that. */
export const editTo = (
  { index, rule }: Omit<ConditionOptions<EditableCondition>, "condition">,
  condition: EditableCondition,
  typed?: Exclude<ConditionPart, "segment">
) =>
  ConfigEdit.ChangedCondition({
    condition,
    index,
    rule,
    ...(typed !== undefined && { typed }),
  });

/** The message for `editTo`. */
export const changeTo = (...change: Parameters<typeof editTo>) =>
  EditorMessage.EditedConfig({ edit: editTo(...change) });

/** What the field for a part of a condition needs: its place in the editor, and what is wrong with it. */
export const fieldFor =
  (
    { i18n, model }: EditorView,
    { condition, index, rule }: ConditionOptions<EditableCondition>
  ) =>
  (name: ConditionPart) => {
    const field = conditionField({ index, rule }, name);

    return {
      error: gapOf(condition).pipe(
        Option.filter(
          (found) =>
            partOfGap(found) === name && Arr.contains(model.left, field)
        ),
        Option.map((found) => editorTexts(i18n).text(`gap.${found}`)),
        Option.getOrUndefined
      ),
      isLabelHidden: index > 0,
      key: name,
      place: { field, row: ruleRow(rule) },
    };
  };
