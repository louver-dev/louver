import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Str from "effect/String";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import {
  brokenFields,
  conditionField,
} from "#dashboard/flag-config/editable/broken-fields.ts";
import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import { rowsOf, ruleRow, targetNames } from "#dashboard/flag-config/rows.ts";
import {
  keyBeside,
  searchKeys,
  withMoreKeys,
} from "#dashboard/flag-config/targets/listed-keys.ts";
import { withoutTarget } from "#dashboard/flag-config/targets/targets.ts";
import type { TargetSchema } from "#dashboard/flag-config/targets/targets.ts";
import { ListAttributes } from "#dashboard/projects/queries/project/list-attributes.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { submitTargetForm, targetField } from "./add-rows.ts";
import { CreateRule } from "./create-rule.ts";
import {
  EditorEvents,
  EditorMessage,
  EditorModelSchema,
  EditorPropsSchema,
} from "./editor-message.ts";
import { EditorPanel } from "./editor-panel.ts";
import { configIn, newTargetIn, viewOf } from "./editor-view.ts";
import {
  buttonNames,
  focusNextButton,
  focusNextField,
  searchField,
} from "./next-focus.ts";
import { isRowOpen } from "./row-toggle.ts";

const emitEdit = (edit: typeof ConfigEdit.Type) =>
  EditorEvents.EditedConfig({ edit });

const keepTarget = (
  { place }: Pick<typeof EditorPropsSchema.Type, "place">,
  target: Option.Option<typeof TargetSchema.Type>
) => DraftsMessage.TypedTarget({ place, target });

const fieldsToFill = (props: typeof EditorPropsSchema.Type) =>
  brokenFields(configIn(props), props.asked.row);

const firstPartOf = ({ type }: EditableCondition) =>
  type === "segment" ? "segment" : "attribute";

const typedIn = (edit: typeof ConfigEdit.Type) =>
  ConfigEdit.guards.ChangedCondition(edit) && edit.typed !== undefined
    ? conditionField(edit, edit.typed)
    : "";

const listAfter =
  ({ field, isOpen }: { readonly field: string; readonly isOpen: boolean }) =>
  (open: string) => {
    if (isOpen) {
      return field;
    }

    return open === field ? "" : open;
  };

const isIn = (row: string) => Str.startsWith(`${row}/`);

const RefreshAttributes = loadAgain("flags/RefreshAttributes", ListAttributes);

const ofFlag = ({
  props,
}: {
  readonly props: Pick<typeof EditorPropsSchema.Type, "flag">;
}) => ({ projectId: props.flag.projectId });

/** Changes who gets what. It shows the draft, or the saved configuration without one, and keeps neither. What the person types into the form for new exceptions stays in `Drafts`, so it is still there when they come back. A component from it draws its panel with `viewOf`. */
export const EditorLogic = Component.define({
  events: EditorEvents,
  message: EditorMessage,
  model: EditorModelSchema,
  name: "RulesEditor",
  props: EditorPropsSchema,
  queries: {
    attributes: { args: ofFlag, query: ListAttributes },
    version: { args: ofFlag, query: WatchVersion },
  },
  reads: { drafts: Drafts, i18n: Texts },
}).logic({
  init: ({ props }) => {
    const missing = fieldsToFill(props);

    return {
      keySearches: {},
      left: missing,
      next: missing[0] ?? "",
      openList: "",
      typing: "",
    };
  },
  update: {
    AskedToComplete: (state) => {
      const missing = fieldsToFill(state.props);

      return state
        .evolve({
          left: (left) => Arr.union(left, missing),
          next: missing[0] ?? "",
        })
        .run(focusNextField);
    },

    ClearedKeySearch: (state, { row }) =>
      state
        .evolve({
          keySearches: Rec.set(row, searchKeys("")),
          next: searchField(row),
        })
        .run(focusNextField),

    CompletedCreateRule: (state, { condition, id }) =>
      state
        .evolve({
          next: conditionField({ index: 0, rule: id }, firstPartOf(condition)),
        })
        .emit(emitEdit(ConfigEdit.AddedRule({ condition, id })))
        .emit(
          EditorEvents.ChangedOpenRows({
            open: Arr.union(state.props.open, [ruleRow(id)]),
          })
        ),

    EditedConfig: (state, { edit }) =>
      state.evolve({ typing: typedIn(edit) }).emit(emitEdit(edit)),

    FoundOldAttributes: (state) => state.run(RefreshAttributes.make()),

    LeftField: (state, { field, row }) =>
      state.evolve({
        left: (left) =>
          Arr.contains(brokenFields(configIn(state.props), row), field)
            ? Arr.union(left, [field])
            : Arr.filter(
                left,
                (known) => known === targetField || known !== field
              ),
        next: (next) => (next === field ? "" : next),
        typing: (typing) => (typing === field ? "" : typing),
      }),

    PressedAddCondition: (state, { condition, index, rule }) =>
      state
        .evolve({
          next: conditionField({ index, rule }, firstPartOf(condition)),
        })
        .emit(emitEdit(ConfigEdit.AddedCondition({ condition, rule }))),

    PressedAddRule: (state, { condition }) =>
      state.run(CreateRule.make({ condition })),

    PressedEnter: (state) => state.run(submitTargetForm),

    PressedMoreKeys: (state, { next, row }) =>
      state
        .evolve({
          keySearches: (searches) =>
            Rec.set(searches, row, withMoreKeys(searches[row])),
          next,
        })
        .run(focusNextButton),

    PressedMoveRule: (state, { rule, to }) => {
      const { rules } = configIn(state.props);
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
      const { rules, targets } = configIn(state.props);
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
      const { rules, targets } = configIn(state.props);

      const index = Arr.findFirstIndex(
        targets,
        ({ keys, kind }) =>
          kind === target.kind && Arr.contains(keys, target.key)
      ).pipe(Option.getOrElse(() => 0));

      const { key, kind } = target;
      const keys = targets[index]?.keys ?? [];
      const left = Arr.filter(keys, (known) => known !== key);
      const names = targetNames({ keys, kind });
      const [row = ""] = names;
      const [nextRow = ""] = targetNames({ keys: left, kind });
      const search = state.model.keySearches[row];

      return state
        .evolve({
          keySearches: (searches) =>
            search === undefined
              ? searches
              : Rec.set(Rec.remove(searches, row), nextRow, search),
          next: Option.match(keyBeside(keys, key, search), {
            onNone: () =>
              Arr.isReadonlyArrayEmpty(left)
                ? (rowsOf({ rules, targets: withoutTarget(targets, target) })[
                    index
                  ] ?? "")
                : searchField(nextRow),
            onSome: (beside) => buttonNames.removeTarget({ key: beside, kind }),
          }),
        })
        .emit(emitEdit(ConfigEdit.RemovedTarget(target)))
        .emit(
          EditorEvents.ChangedOpenRows({
            open: Arr.difference(
              isRowOpen(open, names) ? Arr.union(open, names) : open,
              targetNames({ keys: [key], kind })
            ),
          })
        )
        .run(focusNextField)
        .run(focusNextButton);
    },

    SearchedKeys: (state, { query, row }) =>
      state.evolve({ keySearches: Rec.set(row, searchKeys(query)) }),

    SubmittedTarget: (state, { edit }) =>
      Option.match(edit, {
        onNone: () => state.evolve({ left: Arr.append(targetField) }),
        onSome: (added) =>
          state
            .evolve({ next: buttonNames.addTarget })
            .emit(emitEdit(added))
            .send(Drafts, keepTarget(state.props, Option.none()))
            .run(focusNextButton),
      }),

    ToggledList: (state, toggled) =>
      state.evolve({ openList: listAfter(toggled) }),

    ToggledRow: (state, { names }) => {
      const { open } = state.props;

      return state.emit(
        EditorEvents.ChangedOpenRows({
          open: isRowOpen(open, names)
            ? Arr.difference(open, names)
            : Arr.union(open, names),
        })
      );
    },

    ToggledTarget: (state) => {
      const { on: variant } = state.props.flag.defaultVariants;

      return Option.match(newTargetIn(state.reads.drafts, state.props), {
        onNone: () =>
          state
            .evolve({
              left: Arr.filter((field: string) => field !== targetField),
              next: targetField,
            })
            .send(
              Drafts,
              keepTarget(
                state.props,
                Option.some({ key: "", kind: "user", variant })
              )
            ),
        onSome: () =>
          state
            .evolve({ next: buttonNames.addTarget })
            .send(Drafts, keepTarget(state.props, Option.none()))
            .run(focusNextButton),
      });
    },

    TypedAttribute: (state, { edit, ...list }) =>
      state
        .evolve({ openList: listAfter(list), typing: typedIn(edit) })
        .emit(emitEdit(edit)),

    TypedTarget: (state, { target }) =>
      state.send(Drafts, keepTarget(state.props, Option.some(target))),
  },
});

/** Changes who gets what from a flag. */
export const RulesEditor = Html.component(EditorLogic).make({
  view: (html, model) =>
    EditorPanel(
      html,
      viewOf({ ...html.reads, model, props: html.props, queries: html.queries })
    ),
});
