import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Str from "effect/String";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { editable } from "../../flag-config/editable-config.ts";
import { ruleMarks } from "../../flag-config/rule-marks.ts";
import { isKind } from "../../flag-config/targets.ts";
import { readShare } from "../../flag-config/written-share.ts";
import { Texts } from "../../i18n.ts";
import { segmentNameOf } from "../../projects/name-of.ts";
import { AddRuleButton, targetField } from "./add-rows.ts";
import { FreshField, firstField, missingFields } from "./condition-fields.ts";
import { CreateRule } from "./create-rule.ts";
import {
  EditorEvents,
  EditorMessage,
  EditorModelSchema,
  EditorPropsSchema,
} from "./editor-message.ts";
import { EditorPanel } from "./editor-panel.ts";
import { AddConditionButton } from "./rule-fields.ts";

const emitEdit = (edit: typeof ConfigEdit.Type) =>
  EditorEvents.Edited({ edit });

const shown = ({
  current,
  draft,
}: Pick<typeof EditorPropsSchema.Type, "current" | "draft">) =>
  draft.pipe(
    Option.map(({ config }) => config),
    Option.getOrElse(() => editable(current.config))
  );

const fieldsToFill = (props: typeof EditorPropsSchema.Type) =>
  Arr.flatMap(shown(props).rules, (rule) =>
    rule.id === props.asked.rule ? missingFields(rule) : []
  );

/** Changes who gets what. It shows the draft, or the saved configuration without one, and keeps neither. */
export const RulesEditor = Html.component({
  events: EditorEvents,
  message: EditorMessage,
  model: EditorModelSchema,
  name: "RulesEditor",
  props: EditorPropsSchema,
  reads: { i18n: Texts },
}).make({
  init: ({ props }) => {
    const missing = fieldsToFill(props);

    return {
      fresh: missing[0] ?? "",
      left: missing,
      newTarget: Option.none(),
      touchedRule: "",
      typedKind: Option.none(),
      typedShare: Option.none(),
    };
  },
  onPropsChange: ({ asked }, previous) =>
    asked.count === previous.asked.count
      ? undefined
      : EditorMessage.Asked({ rule: asked.rule }),
  update: {
    Asked: (state) => {
      const missing = fieldsToFill(state.props);

      return state
        .evolve({
          fresh: missing[0] ?? "",
          left: (left) => Arr.union(left, missing),
        })
        .run(HtmlCommand.focus(FreshField, () => Component.noop));
    },

    CreatedRule: (state, { condition, id }) =>
      state
        .evolve({ fresh: firstField(id, 0) })
        .emit(emitEdit(ConfigEdit.AddedRule({ condition, id })))
        .emit(EditorEvents.ToggledRow({ row: id })),

    Edited: (state, { edit }) => state.emit(emitEdit(edit)),

    LeftField: (state, { field }) =>
      state.evolve({ fresh: "", left: (left) => Arr.union(left, [field]) }),

    LeftKind: (state) =>
      state.evolve({
        typedKind: (typed) =>
          typed.pipe(
            Option.filter(({ text }) => !isKind(text)),
            Option.map((kind) => ({ ...kind, hasLeft: true }))
          ),
      }),

    LeftShare: (state) =>
      state.evolve({
        typedShare: (typed) =>
          typed.pipe(
            Option.filter(({ text }) => Result.isFailure(readShare(text))),
            Option.map((share) => ({ ...share, hasLeft: true }))
          ),
      }),

    PressedAddCondition: (state, { condition, index, rule }) =>
      state
        .evolve({ fresh: firstField(rule, index), touchedRule: rule })
        .emit(emitEdit(ConfigEdit.AddedCondition({ condition, rule }))),

    PressedAddRule: (state, { condition }) =>
      state.run(CreateRule.make({ condition })),

    PressedRemoveCondition: (state, { index, rule }) =>
      state
        .evolve({
          left: (left) =>
            Arr.filter(left, (field) => !Str.startsWith(rule)(field)),
          touchedRule: rule,
        })
        .emit(emitEdit(ConfigEdit.RemovedCondition({ index, rule })))
        .run(HtmlCommand.focus(AddConditionButton, () => Component.noop)),

    PressedRemoveRule: (state, { rule }) =>
      state
        .emit(emitEdit(ConfigEdit.RemovedRule({ rule })))
        .run(HtmlCommand.focus(AddRuleButton, () => Component.noop)),

    SubmittedTarget: (state) =>
      Option.match(state.model.newTarget, {
        onNone: () => state.model,
        onSome: (target) => {
          const key = Str.trim(target.key);

          return Str.isEmpty(key) || !isKind(target.kind)
            ? state.evolve({ left: Arr.append(targetField) })
            : state
                .evolve({
                  left: Arr.filter((field: string) => field !== targetField),
                  newTarget: Option.none(),
                })
                .emit(emitEdit(ConfigEdit.AddedTarget({ ...target, key })))
                .run(HtmlCommand.focus(AddRuleButton, () => Component.noop));
        },
      }),

    ToggledRow: (state, { row }) =>
      state.emit(EditorEvents.ToggledRow({ row })),

    ToggledTarget: (state) => {
      const { on: variant } = state.props.flag.defaultVariants;

      return state.evolve({
        newTarget: Option.match({
          onNone: () => Option.some({ key: "", kind: "user", variant }),
          onSome: () => Option.none(),
        }),
      });
    },

    TypedKind: (state, { place, text }) => {
      const next = state.evolve({
        typedKind: Option.some({ hasLeft: false, place, text }),
      });

      return isKind(text)
        ? next.emit(emitEdit(ConfigEdit.PickedKind({ kind: text, place })))
        : next;
    },

    TypedShare: (state, { place, text, variant }) => {
      const next = state.evolve({
        typedShare: Option.some({ hasLeft: false, place, text, variant }),
      });

      return Result.match(readShare(text), {
        onFailure: () => next,
        onSuccess: (weight) =>
          next.emit(
            emitEdit(ConfigEdit.ChangedShare({ place, variant, weight }))
          ),
      });
    },

    TypedTarget: (state, { target }) =>
      state.evolve({ newTarget: Option.some(target) }),
  },
  view: (html, model) => {
    const { decidingRow, draft, flag, open, segments } = html.props;
    const { i18n } = html.reads;

    return EditorPanel(html, {
      flag,
      i18n,
      model,
      open,
      segments,
      decidingRow,
      config: shown(html.props),
      markOf: Option.match(draft, {
        onNone: () => () => Option.none(),
        onSome: ruleMarks,
      }),
      segmentName: segmentNameOf(segments),
    });
  },
});
