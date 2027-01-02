import { IconButton } from "@louver/ui/button";
import { SelectField } from "@louver/ui/field";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import { EditorMessage } from "#dashboard/flags/editor/editor-message.ts";
import type {
  EditorHtml,
  EditorView,
} from "#dashboard/flags/editor/editor-view.ts";
import { SegmentPicker } from "#dashboard/flags/rules/segment-picker.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { AttributeFields } from "./attribute-fields.ts";
import { changeTo, fieldFor } from "./condition-part.ts";
import type { ConditionOptions } from "./condition-part.ts";

type Segment = Extract<EditableCondition, { readonly type: "segment" }>;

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
  const { error, isLabelHidden, place } = fieldFor(view, options)("segment");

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
  options: ConditionOptions<EditableCondition>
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
