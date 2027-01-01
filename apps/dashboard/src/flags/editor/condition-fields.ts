import { IconButton } from "@louver/ui/button";
import { SelectField, TextAreaField, TextField } from "@louver/ui/field";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { hasEmail } from "#dashboard/domain/has-email.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import {
  conditionField,
  partOfGap,
} from "#dashboard/flag-config/editable/broken-fields.ts";
import type { ConditionPart } from "#dashboard/flag-config/editable/broken-fields.ts";
import { gapOf } from "#dashboard/flag-config/editable/condition.ts";
import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import { ruleRow } from "#dashboard/flag-config/rows.ts";
import { SegmentPicker } from "#dashboard/flags/rules/segment-picker.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { nextField } from "./next-focus.ts";
import type { AttributeCondition } from "./operator-choices.ts";
import {
  operatorItems,
  operatorOf,
  takesSeveral,
  withOperator,
} from "./operator-choices.ts";

interface ConditionOptions<C extends EditableCondition> {
  readonly condition: C;
  readonly index: number;
  readonly rule: string;
}

type Segment = Extract<EditableCondition, { readonly type: "segment" }>;

const changeTo = (
  { index, rule }: Omit<ConditionOptions<EditableCondition>, "condition">,
  condition: EditableCondition
) =>
  EditorMessage.EditedConfig({
    edit: ConfigEdit.ChangedCondition({ condition, index, rule }),
  });

const partOf =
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

const AttributeFields = (
  html: EditorHtml,
  view: EditorView,
  options: ConditionOptions<AttributeCondition>
) => {
  const { i18n } = view;
  const { condition } = options;
  const { attribute, kind, operator, text } = condition;
  const part = partOf(view, options);
  const isLabelHidden = options.index > 0;

  const kindPart = part("kind");
  const attributePart = part("attribute");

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
      (takesSeveral(operator)
        ? TextAreaField(html, {
            ...valuePart,
            element: nextField(html, view, valuePart.place).area,
            hint: editorTexts(i18n).text("valueHint"),
            isLow: true,
            label: editorTexts(i18n).text("values"),
            note: hasEmail(text) ? editorTexts(i18n).text("emailNote") : "",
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
    scope,
    segment,
  }: {
    readonly scope: NonNullable<EditorView["segmentScope"]>;
    readonly segment: string;
  }
) =>
  html.p
    .class(
      "col-span-full flex flex-wrap gap-x-4 gap-y-1 wrap-anywhere pointer-coarse:gap-6 pointer-coarse:py-3"
    )
    .children(
      Option.match(
        Arr.findFirst(segments, ({ key }) => key === segment),
        {
          onNone: () => false,
          onSome: ({ key, name }) =>
            TextLink(html, { href: scope.page(key) }).children(
              editorTexts(i18n).text("openSegment", { name })
            ),
        }
      ),
      TextLink(html, { href: scope.list }).children(
        editorTexts(i18n).text("newSegment")
      )
    );

const SegmentFields = (
  html: EditorHtml,
  view: EditorView,
  options: ConditionOptions<Segment>
) => {
  const { flag, i18n, segmentScope: scope, segments } = view;
  const { condition, index, rule } = options;
  const { negate, segment } = condition;
  const { error, isLabelHidden, place } = partOf(view, options)("segment");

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
    ...(scope === undefined
      ? []
      : [
          SegmentPicker(html, {
            key: `${rule} ${index}`,
            onEmit: {
              LeftField: () => EditorMessage.LeftField(place),
              PickedSegment: ({ key }) =>
                changeTo(options, { ...condition, segment: key }),
            },
            props: {
              error,
              isLabelHidden,
              environmentId: scope.environmentId,
              isGone: Arr.contains(scope.goneSegments, segment),
              isNext: view.model.next === place.field,
              label: i18n.text("condition.segment"),
              name: Arr.findFirst(segments, ({ key }) => key === segment).pipe(
                Option.map(({ name }) => name),
                Option.getOrUndefined
              ),
              projectId: flag.projectId,
              value: segment,
            },
          }),
          SegmentLinks(html, view, { scope, segment }),
        ]),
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
