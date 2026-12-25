import { IconButton } from "@louver/ui/button";
import { SelectField, TextField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Html from "effect/ui/html/Html";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { gapOf } from "../../flag-config/editable-condition.ts";
import type {
  EditableCondition,
  Gap,
} from "../../flag-config/editable-condition.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { FocusWhenFresh } from "./focus-when-fresh.ts";
import type { AttributeCondition } from "./operator-choices.ts";
import { operatorItems, operatorOf, withOperator } from "./operator-choices.ts";

interface ConditionOptions<C extends EditableCondition> {
  readonly condition: C;
  readonly index: number;
  readonly rule: string;
}

type Segment = Extract<EditableCondition, { readonly type: "segment" }>;

const listOperators = ["in", "contains", "startsWith", "endsWith"];

/** The field that gets the focus: the one that `fresh` in the model names. */
export const FreshField = Html.ref("FreshField", "input");

/** The name of the first field of a condition, which gets the focus when the condition is new. */
export const firstField = (rule: string, index: number) =>
  `${rule}/${index}/first`;

const secondField = (rule: string, index: number) => `${rule}/${index}/value`;

const kindField = (rule: string, index: number) => `${rule}/${index}/kind`;

/** The names of the fields that a rule still needs, in their order. */
export const missingFields = ({
  conditions,
  id,
}: {
  readonly conditions: readonly EditableCondition[];
  readonly id: string;
}) =>
  Arr.flatMap(conditions, (condition, index) =>
    Option.match(gapOf(condition), {
      onNone: () => [],
      onSome: Match.type<Gap>().pipe(
        Match.when("kind", () => [kindField(id, index)]),
        Match.when("attribute", () => [firstField(id, index)]),
        Match.whenOr("number", "value", () => [secondField(id, index)]),
        Match.orElse(() => [])
      ),
    })
  );

const changeTo = (
  { index, rule }: Omit<ConditionOptions<EditableCondition>, "condition">,
  condition: EditableCondition
) =>
  EditorMessage.Edited({
    edit: ConfigEdit.ChangedCondition({ condition, index, rule }),
  });

const AttributeFields = (
  html: EditorHtml,
  { i18n, model }: EditorView,
  options: ConditionOptions<AttributeCondition>
) => {
  const { condition, index, rule } = options;
  const { attribute, kind, operator, text } = condition;
  const first = firstField(rule, index);
  const second = secondField(rule, index);
  const third = kindField(rule, index);
  const gap = gapOf(condition);
  const isLabelHidden = index > 0;

  const problem = (field: string, gaps: readonly Gap[]) =>
    gap.pipe(
      Option.filter(
        (found) => Arr.contains(gaps, found) && Arr.contains(model.left, field)
      ),
      Option.map((found) => i18n.text(`editor.gap.${found}`)),
      Option.getOrUndefined
    );

  const plain = (field: string) =>
    html.input
      .attrs({
        autocapitalize: "none",
        autocomplete: "off",
        autocorrect: "off",
        spellcheck: "false",
      })
      .onMount(FocusWhenFresh({ isFresh: model.fresh === field }))
      .on("blur", EditorMessage.LeftField({ field }));

  const written = (field: string) =>
    model.fresh === field ? plain(field).ref(FreshField) : plain(field);

  const isList = Arr.contains(listOperators, operator);

  return [
    TextField(html, {
      isLabelHidden,
      element: written(third).attr("list", "known-kinds"),
      error: problem(third, ["kind"]),
      key: "kind",
      label: i18n.text("editor.kind"),
      onUpdate: (value) => changeTo(options, { ...condition, kind: value }),
      value: kind,
    }),
    TextField(html, {
      isLabelHidden,
      element: written(first).attr("list", "known-attributes"),
      error: problem(first, ["attribute"]),
      key: "attribute",
      label: i18n.text("editor.attribute"),
      onUpdate: (value) =>
        changeTo(options, { ...condition, attribute: value }),
      value: attribute,
    }),
    SelectField(html, {
      isLabelHidden,
      items: operatorItems(i18n),
      key: "operator",
      label: i18n.text("editor.operator"),
      onPick: (picked) => changeTo(options, withOperator(condition, picked)),
      value: operatorOf(condition),
    }),
    operator !== "exists" &&
      TextField(html, {
        isLabelHidden,
        element: written(second).attr(
          "inputmode",
          isList ? undefined : "decimal"
        ),
        error: problem(second, ["number", "value"]),
        hint: isList ? i18n.text("editor.valueHint") : undefined,
        key: "value",
        label: i18n.text(isList ? "editor.values" : "editor.value"),
        onUpdate: (value) => changeTo(options, { ...condition, text: value }),
        value: text,
      }),
  ];
};

const SegmentFields = (
  html: EditorHtml,
  { i18n, segments }: EditorView,
  options: ConditionOptions<Segment>
) => {
  const { condition } = options;
  const { negate, segment } = condition;
  const isLabelHidden = options.index > 0;

  const isKnown = Arr.some(segments, ({ key }) => key === segment);

  return [
    SelectField(html, {
      isLabelHidden,
      items: [
        { label: i18n.text("editor.inSegment"), value: "is" },
        { label: i18n.text("editor.notInSegment"), value: "not" },
      ],
      key: "membership",
      label: i18n.text("editor.operator"),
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
            ? "grid-cols-[6rem_minmax(0,1fr)_11rem_minmax(0,1.4fr)]"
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
            label: i18n.text("editor.removeCondition", {
              place: `${index + 1}`,
            }),
            onPress: EditorMessage.PressedRemoveCondition({ index, rule }),
          })
        )
    );
};
