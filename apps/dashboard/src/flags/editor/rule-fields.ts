import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Html from "effect/ui/html/Html";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import type { EditableCondition } from "../../flag-config/editable-condition.ts";
import type { EditableConfig } from "../../flag-config/editable-config.ts";
import { ConditionFields } from "./condition-fields.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { ServeFields } from "./serve-fields.ts";

/** The button "Add condition" of the rule that the person changed last. */
export const AddConditionButton = Html.ref("AddConditionButton", "button");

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

const Foot = (
  html: EditorHtml,
  { config, i18n }: EditorView,
  { id, index }: { readonly id: string; readonly index: number }
) => {
  const moveTo = (to: number) =>
    EditorMessage.Edited({ edit: ConfigEdit.MovedRule({ rule: id, to }) });

  return html.div.class("-ms-3 flex flex-wrap gap-1.5").children(
    index > 0 &&
      Button(html, { onPress: moveTo(index - 1), variant: "quiet" })
        .key("up")
        .children(Icon(html, "up"), i18n.text("editor.moveUp")),
    index < config.rules.length - 1 &&
      Button(html, { onPress: moveTo(index + 1), variant: "quiet" })
        .key("down")
        .children(Icon(html, "down"), i18n.text("editor.moveDown")),
    Button(html, {
      isDanger: true,
      onPress: EditorMessage.PressedRemoveRule({ rule: id }),
      variant: "quiet",
    })
      .key("remove")
      .children(i18n.text("editor.removeRule"))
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
  const { i18n, model } = view;
  const { index, rule } = options;
  const { conditions, id, serve } = rule;

  const add = (condition: EditableCondition) =>
    EditorMessage.PressedAddCondition({
      condition,
      index: conditions.length,
      rule: id,
    });

  return html.div.class("grid gap-5").children(
    html.fieldset.class("grid min-w-0 gap-2.5").children(
      html.legend
        .class("mb-2 font-semibold")
        .children(i18n.text("editor.conditions")),
      html.ul
        .class("grid gap-3")
        .children(
          Arr.map(conditions, (condition, at) =>
            ConditionFields(html, view, { condition, index: at, rule: id })
          )
        ),
      html.div.class("flex flex-wrap gap-1.5").children(
        Button(html, {
          element:
            model.touchedRule === id
              ? html.button.ref(AddConditionButton)
              : html.button,
          onPress: add(emptyCondition),
        }).children(Icon(html, "plus"), i18n.text("editor.addCondition")),
        Option.match(segmentCondition(view), {
          onNone: () => false,
          onSome: (condition) =>
            Button(html, { onPress: add(condition) }).children(
              Icon(html, "plus"),
              i18n.text("editor.addSegment")
            ),
        })
      )
    ),
    ServeFields(html, view, { place: Option.some(id), serve }),
    Foot(html, view, { id, index })
  );
};
