import { IconButton } from "@louver/ui/button";
import { SelectField, TextAreaField, TextField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import {
  conditionField,
  partOfGap,
} from "../../flag-config/editable/broken-fields.ts";
import type { ConditionPart } from "../../flag-config/editable/broken-fields.ts";
import { gapOf } from "../../flag-config/editable/condition.ts";
import type { EditableCondition } from "../../flag-config/editable/condition.ts";
import { ruleRow } from "../../flag-config/rows.ts";
import { editorTexts } from "../../texts/areas/editor/editor-texts.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { nextField } from "./next-focus.ts";
import type { AttributeCondition } from "./operator-choices.ts";
import { operatorItems, operatorOf, withOperator } from "./operator-choices.ts";

interface ConditionOptions<C extends EditableCondition> {
  readonly condition: C;
  readonly index: number;
  readonly rule: string;
}

type Segment = Extract<EditableCondition, { readonly type: "segment" }>;

const listOperators = ["in", "contains", "startsWith", "endsWith"];

const changeTo = (
  { index, rule }: Omit<ConditionOptions<EditableCondition>, "condition">,
  condition: EditableCondition
) =>
  EditorMessage.Edited({
    edit: ConfigEdit.ChangedCondition({ condition, index, rule }),
  });

const AttributeFields = (
  html: EditorHtml,
  view: EditorView,
  options: ConditionOptions<AttributeCondition>
) => {
  const { i18n, model } = view;
  const { condition, index, rule } = options;
  const { attribute, kind, operator, text } = condition;
  const gap = gapOf(condition);
  const isLabelHidden = index > 0;

  const part = (name: ConditionPart) => {
    const field = conditionField({ index, rule }, name);
    const place = { field, row: ruleRow(rule) };

    const isWrong =
      Option.exists(gap, (found) => partOfGap(found) === name) &&
      Arr.contains(model.left, field);

    return {
      isLabelHidden,
      place,
      error: gap.pipe(
        Option.filter(() => isWrong),
        Option.map((found) => editorTexts(i18n).text(`gap.${found}`)),
        Option.getOrUndefined
      ),
      key: name,
    };
  };

  const kindPart = part("kind");
  const attributePart = part("attribute");
  const isList = Arr.contains(listOperators, operator);

  const valuePart = {
    ...part("value"),
    onUpdate: (value: string) =>
      changeTo(options, { ...condition, text: value }),
    value: text,
  };

  return [
    TextField(html, {
      ...kindPart,
      element: nextField(html, view, kindPart.place).input.attr(
        "list",
        "known-kinds"
      ),
      label: editorTexts(i18n).text("kind"),
      onUpdate: (value) => changeTo(options, { ...condition, kind: value }),
      value: kind,
    }),
    TextField(html, {
      ...attributePart,
      element: nextField(html, view, attributePart.place).input.attr(
        "list",
        "known-attributes"
      ),
      label: editorTexts(i18n).text("attribute"),
      onUpdate: (value) =>
        changeTo(options, { ...condition, attribute: value }),
      value: attribute,
    }),
    SelectField(html, {
      isLabelHidden,
      items: operatorItems(i18n),
      key: "operator",
      label: editorTexts(i18n).text("operator"),
      onPick: (picked) => changeTo(options, withOperator(condition, picked)),
      value: operatorOf(condition),
    }),
    operator !== "exists" &&
      (isList
        ? TextAreaField(html, {
            ...valuePart,
            element: nextField(html, view, valuePart.place).area,
            hint: editorTexts(i18n).text("valueHint"),
            isLow: true,
            label: editorTexts(i18n).text("values"),
          })
        : TextField(html, {
            ...valuePart,
            element: nextField(html, view, valuePart.place).input.attr(
              "inputmode",
              "decimal"
            ),
            label: editorTexts(i18n).text("value"),
          })),
  ];
};

const SegmentLinks = (
  html: EditorHtml,
  { i18n, segments }: EditorView,
  {
    links,
    segment,
  }: {
    readonly links: NonNullable<EditorView["segmentLinks"]>;
    readonly segment: string;
  }
) => {
  const link = html.a.class(
    "underline decoration-edge underline-offset-3 hover:decoration-ink pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
  );

  return html.p
    .class("col-span-full flex flex-wrap gap-x-4 gap-y-1 wrap-anywhere")
    .children(
      Option.match(
        Arr.findFirst(segments, ({ key }) => key === segment),
        {
          onNone: () => false,
          onSome: ({ key, name }) =>
            link
              .attr("href", links.page(key))
              .children(editorTexts(i18n).text("openSegment", { name })),
        }
      ),
      link
        .attr("href", links.list)
        .children(editorTexts(i18n).text("newSegment"))
    );
};

const SegmentFields = (
  html: EditorHtml,
  view: EditorView,
  options: ConditionOptions<Segment>
) => {
  const { i18n, segmentLinks: links, segments } = view;
  const { condition } = options;
  const { negate, segment } = condition;
  const isLabelHidden = options.index > 0;

  const isKnown = Arr.some(segments, ({ key }) => key === segment);

  return [
    SelectField(html, {
      isLabelHidden,
      items: [
        { label: editorTexts(i18n).text("inSegment"), value: "is" },
        { label: editorTexts(i18n).text("notInSegment"), value: "not" },
      ],
      key: "membership",
      label: editorTexts(i18n).text("operator"),
      onPick: (picked) =>
        changeTo(options, { ...condition, negate: picked === "not" }),
      value: negate ? "not" : "is",
    }),
    SelectField(html, {
      isLabelHidden,
      items: [
        ...(isKnown ? [] : [{ label: segment, value: segment }]),
        ...Arr.map(segments, ({ key, name }) => ({ label: name, value: key })),
      ],
      key: "segment",
      label: i18n.text("condition.segment"),
      onPick: (key) => changeTo(options, { ...condition, segment: key }),
      value: segment,
    }),
    ...(links === undefined
      ? []
      : [SegmentLinks(html, view, { links, segment })]),
  ];
};

/** One condition of a rule with a field for each of its parts. */
export const ConditionFields = (
  html: EditorHtml,
  view: EditorView,
  options: {
    readonly condition: EditableCondition;
    readonly index: number;
    readonly rule: string;
  }
) => {
  const { condition, index, rule } = options;
  const { i18n } = view;

  return html.li
    .key(`${index} ${condition.type}`)
    .class("flex items-start gap-1.5")
    .children(
      html.div
        .class(
          "grid min-w-0 flex-1 gap-x-2 gap-y-2.5 @max-2xl/rules:grid-cols-2",
          condition.type === "attribute"
            ? "grid-cols-[9rem_minmax(0,1fr)_11rem_minmax(0,1.4fr)]"
            : "grid-cols-2"
        )
        .children(
          condition.type === "attribute"
            ? AttributeFields(html, view, { condition, index, rule })
            : SegmentFields(html, view, { condition, index, rule })
        ),
      html.div
        .class("grid h-9 place-items-center", index === 0 && "mt-6.5")
        .children(
          IconButton(html, {
            icon: "close",
            label: editorTexts(i18n).text("removeCondition", {
              place: `${index + 1}`,
            }),
            onPress: EditorMessage.PressedRemoveCondition({ index, rule }),
          })
        )
    );
};
