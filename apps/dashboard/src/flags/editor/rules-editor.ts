import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import {
  brokenFields,
  conditionField,
} from "../../flag-config/editable/broken-fields.ts";
import { editable } from "../../flag-config/editable/config.ts";
import { rowsOf, ruleRow, targetNames } from "../../flag-config/rows.ts";
import { ruleMarks } from "../../flag-config/rule-marks.ts";
import { withoutTarget } from "../../flag-config/targets/targets.ts";
import { segmentNameOf } from "../../projects/name-of.ts";
import { AppRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import type { Translator } from "../../texts/i18n.ts";
import { submitTargetForm, targetField } from "./add-rows.ts";
import { CreateRule } from "./create-rule.ts";
import {
  EditorEvents,
  EditorMessage,
  EditorModelSchema,
  EditorPropsSchema,
} from "./editor-message.ts";
import { EditorPanel } from "./editor-panel.ts";
import type { EditorView } from "./editor-view.ts";
import { buttonNames, focusNextButton, focusNextField } from "./next-focus.ts";
import { isRowOpen } from "./row-toggle.ts";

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
  brokenFields(shown(props), props.asked.row);

const isIn = (row: string) => Str.startsWith(`${row}/`);

/** Changes who gets what. It shows the draft, or the saved configuration without one, and keeps neither. A component from it draws its panel with `viewOf`. */
export const EditorLogic = Component.define({
  events: EditorEvents,
  message: EditorMessage,
  model: EditorModelSchema,
  name: "RulesEditor",
  props: EditorPropsSchema,
  reads: { i18n: Texts },
}).logic({
  init: ({ props }) => {
    const missing = fieldsToFill(props);

    return { left: missing, newTarget: Option.none(), next: missing[0] ?? "" };
  },
  onPropsChange: ({ asked }, previous) =>
    asked.count === previous.asked.count
      ? undefined
      : EditorMessage.Asked({ row: asked.row }),
  update: {
    Asked: (state) => {
      const missing = fieldsToFill(state.props);

      return state
        .evolve({
          left: (left) => Arr.union(left, missing),
          next: missing[0] ?? "",
        })
        .run(focusNextField);
    },

    CreatedRule: (state, { condition, id }) =>
      state
        .evolve({ next: conditionField({ index: 0, rule: id }, "attribute") })
        .emit(emitEdit(ConfigEdit.AddedRule({ condition, id })))
        .emit(
          EditorEvents.ChangedOpen({
            open: Arr.union(state.props.open, [ruleRow(id)]),
          })
        ),

    Edited: (state, { edit }) => state.emit(emitEdit(edit)),

    LeftField: (state, { field, row }) =>
      state.evolve({
        left: (left) =>
          Arr.contains(brokenFields(shown(state.props), row), field)
            ? Arr.union(left, [field])
            : Arr.filter(
                left,
                (known) => known === targetField || known !== field
              ),
        next: (next) => (next === field ? "" : next),
      }),

    PressedAddCondition: (state, { condition, index, rule }) =>
      state
        .evolve({ next: conditionField({ index, rule }, "attribute") })
        .emit(emitEdit(ConfigEdit.AddedCondition({ condition, rule }))),

    PressedAddRule: (state, { condition }) =>
      state.run(CreateRule.make({ condition })),

    PressedEnter: (state) => state.run(submitTargetForm),

    PressedMoveRule: (state, { rule, to }) => {
      const { rules } = shown(state.props);
      const isUp = Arr.some(Arr.drop(rules, to + 1), ({ id }) => id === rule);
      const { moveDown, moveUp } = buttonNames;
      const isAtEnd = to === (isUp ? 0 : rules.length - 1);

      return state
        .evolve({ next: (isUp === isAtEnd ? moveDown : moveUp)(rule) })
        .emit(emitEdit(ConfigEdit.MovedRule({ rule, to })))
        .run(focusNextButton);
    },

    PressedRemoveCondition: (state, { index, rule }) =>
      state
        .evolve({
          left: Arr.filter((field: string) => !isIn(ruleRow(rule))(field)),
          next: buttonNames.addCondition(rule),
        })
        .emit(emitEdit(ConfigEdit.RemovedCondition({ index, rule })))
        .run(focusNextButton),

    PressedRemoveRule: (state, { rule }) => {
      const { rules, targets } = shown(state.props);
      const others = Arr.filter(rules, ({ id }) => id !== rule);
      const place = rowsOf({ rules, targets }).indexOf(ruleRow(rule));

      return state
        .evolve({
          left: Arr.filter((field: string) => !isIn(ruleRow(rule))(field)),
          next: rowsOf({ rules: others, targets })[place] ?? "",
        })
        .emit(emitEdit(ConfigEdit.RemovedRule({ rule })))
        .run(focusNextButton);
    },

    PressedRemoveTarget: (state, target) => {
      const { open } = state.props;
      const { rules, targets } = shown(state.props);

      const index = Arr.findFirstIndex(
        targets,
        ({ keys, kind }) =>
          kind === target.kind && Arr.contains(keys, target.key)
      ).pipe(Option.getOrElse(() => 0));

      const keys = targets[index]?.keys ?? [];
      const place = keys.indexOf(target.key);
      const neighbour = keys[place + 1] ?? keys[place - 1];
      const rows = rowsOf({ rules, targets: withoutTarget(targets, target) });
      const names = targetNames({ keys, kind: target.kind });

      return state
        .evolve({
          next:
            neighbour === undefined
              ? (rows[index] ?? "")
              : buttonNames.removeTarget({ ...target, key: neighbour }),
        })
        .emit(emitEdit(ConfigEdit.RemovedTarget(target)))
        .emit(
          EditorEvents.ChangedOpen({
            open: Arr.difference(
              isRowOpen(open, names) ? Arr.union(open, names) : open,
              targetNames({ keys: [target.key], kind: target.kind })
            ),
          })
        )
        .run(focusNextButton);
    },

    SubmittedTarget: (state, { edit }) =>
      Option.match(edit, {
        onNone: () => state.evolve({ left: Arr.append(targetField) }),
        onSome: (added) =>
          state
            .evolve({
              newTarget: Option.none(),
              next: buttonNames.addTarget,
            })
            .emit(emitEdit(added))
            .run(focusNextButton),
      }),

    ToggledRow: (state, { names }) => {
      const { open } = state.props;

      return state.emit(
        EditorEvents.ChangedOpen({
          open: isRowOpen(open, names)
            ? Arr.difference(open, names)
            : Arr.union(open, names),
        })
      );
    },

    ToggledTarget: (state) => {
      const { on: variant } = state.props.flag.defaultVariants;

      return Option.match(state.model.newTarget, {
        onNone: () =>
          state.evolve({
            left: Arr.filter((field: string) => field !== targetField),
            newTarget: Option.some({ key: "", kind: "user", variant }),
            next: targetField,
          }),
        onSome: () =>
          state
            .evolve({ newTarget: Option.none(), next: buttonNames.addTarget })
            .run(focusNextButton),
      });
    },

    TypedTarget: (state, { target }) =>
      state.evolve({ newTarget: Option.some(target) }),
  },
});

const linksIn = ({
  env,
  projectKey,
}: NonNullable<(typeof EditorPropsSchema.Type)["scope"]>) =>
  ({
    list: AppRoute.Segments.href({ params: { projectKey }, search: { env } }),
    page: (segmentKey) =>
      AppRoute.Segment.href({
        params: { projectKey, segmentKey },
        search: { env },
      }),
  }) satisfies EditorView["segmentLinks"];

/** What the panel of an editor draws. */
export const viewOf = (options: {
  readonly i18n: Translator;
  readonly model: EditorView["model"];
  readonly props: typeof EditorPropsSchema.Type;
}) => {
  const { i18n, model, props } = options;
  const { decidingRow, draft, flag, open, scope, segments } = props;

  return {
    flag,
    i18n,
    model,
    open,
    segments,
    decidingRow,
    config: shown(props),
    markOf: Option.match(draft, {
      onNone: () => () => Option.none(),
      onSome: ruleMarks,
    }),
    segmentName: segmentNameOf(segments),
    ...(scope && { segmentLinks: linksIn(scope) }),
  } satisfies EditorView;
};

/** Changes who gets what from a flag. */
export const RulesEditor = Html.component(EditorLogic).make({
  view: (html, model) =>
    EditorPanel(
      html,
      viewOf({ model, i18n: html.reads.i18n, props: html.props })
    ),
});
