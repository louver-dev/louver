import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";
import { ruleRow } from "#dashboard/flag-config/rows.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { ConditionFields } from "./condition-fields.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { buttonNames, nextButton } from "./next-focus.ts";
import { ServeFields } from "./serve-fields.ts";

/** A condition on an attribute before anybody filled it in. */
export const emptyCondition: EditableCondition = {
  attribute: "",
  kind: "user",
  negate: false,
  operator: "in",
  text: "",
  type: "attribute",
};

/** The first condition for a rule or a condition about a segment, if the project has one. */
export const segmentCondition = ({ segments }: Pick<EditorView, "segments">) =>
  Option.map(Arr.head(segments), ({ key }) => {
    const condition: EditableCondition = {
      negate: false,
      segment: key,
      type: "segment",
    };

    return condition;
  });

/** The button that deletes a rule. */
export const RemoveRule = (
  html: EditorHtml,
  { i18n }: Pick<EditorView, "i18n">,
  rule: string
) =>
  Button(html, {
    isDanger: true,
    onPress: EditorMessage.PressedRemoveRule({ rule }),
    variant: "quiet",
  })
    .key("remove")
    .children(editorTexts(i18n).text("removeRule"));

const Foot = (
  html: EditorHtml,
  view: EditorView,
  { id, index }: { readonly id: string; readonly index: number }
) => {
  const { config, i18n } = view;

  const moveTo = (to: number) =>
    EditorMessage.PressedMoveRule({ rule: id, to });

  return html.div.class("-ms-3 flex flex-wrap gap-1.5").children(
    index > 0 &&
      Button(html, {
        element: nextButton(html, view, buttonNames.moveUp(id)),
        onPress: moveTo(index - 1),
        variant: "quiet",
      })
        .key("up")
        .children(Icon(html, "up"), editorTexts(i18n).text("moveUp")),
    index < config.rules.length - 1 &&
      Button(html, {
        element: nextButton(html, view, buttonNames.moveDown(id)),
        onPress: moveTo(index + 1),
        variant: "quiet",
      })
        .key("down")
        .children(Icon(html, "down"), editorTexts(i18n).text("moveDown")),
    RemoveRule(html, view, id)
  );
};

/** The conditions of a rule, which can be more or fewer. */
export const ConditionsPart = (
  html: EditorHtml,
  view: EditorView,
  { conditions, id }: Pick<EditableConfig["rules"][number], "conditions" | "id">
) => {
  const { i18n } = view;

  const add = (condition: EditableCondition) =>
    EditorMessage.PressedAddCondition({
      condition,
      index: conditions.length,
      rule: id,
    });

  return html.fieldset.class("grid min-w-0 gap-2.5").children(
    html.legend
      .class("mb-2 font-semibold")
      .children(editorTexts(i18n).text("conditions")),
    html.ul
      .class("grid gap-3")
      .children(
        Arr.map(conditions, (condition, at) =>
          ConditionFields(html, view, { condition, index: at, rule: id })
        )
      ),
    html.div.class("flex flex-wrap gap-1.5").children(
      Button(html, {
        element: nextButton(html, view, buttonNames.addCondition(id)),
        onPress: add(emptyCondition),
      }).children(Icon(html, "plus"), editorTexts(i18n).text("addCondition")),
      Option.match(segmentCondition(view), {
        onNone: () => false,
        onSome: (condition) =>
          Button(html, { onPress: add(condition) }).children(
            Icon(html, "plus"),
            editorTexts(i18n).text("addSegment")
          ),
      })
    )
  );
};

/** The fields of a rule: its conditions, what it serves, and its place in the list. */
export const RuleFields = (
  html: EditorHtml,
  view: EditorView,
  options: {
    readonly index: number;
    readonly rule: EditableConfig["rules"][number];
  }
) => {
  const { index, rule } = options;
  const { id, serve } = rule;

  return html.div.class("grid gap-5").children(
    ConditionsPart(html, view, rule),
    ServeFields(html, view, {
      serve,
      place: Option.some(id),
      row: ruleRow(id),
    }),
    Foot(html, view, { id, index })
  );
};
