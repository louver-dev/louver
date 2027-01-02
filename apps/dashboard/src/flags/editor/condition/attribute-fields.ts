import { Choices } from "@louver/ui/choices";
import { SelectField, TextAreaField, TextField } from "@louver/ui/field";
import { SuggestField } from "@louver/ui/suggest-field";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { writeTexts } from "#dashboard/domain/written-values.ts";
import { knownFor } from "#dashboard/flag-config/attributes/known.ts";
import {
  suggestedAttributes,
  toggleValues,
  valueChoices,
} from "#dashboard/flag-config/attributes/suggestions.ts";
import { unknownPart } from "#dashboard/flag-config/attributes/unknown-part.ts";
import type { UnknownPart } from "#dashboard/flag-config/attributes/unknown-part.ts";
import type { AttributeCondition } from "#dashboard/flag-config/editable/condition.ts";
import { EditorMessage } from "#dashboard/flags/editor/editor-message.ts";
import { emailNote } from "#dashboard/flags/editor/editor-view.ts";
import type {
  EditorHtml,
  EditorView,
} from "#dashboard/flags/editor/editor-view.ts";
import { nextField } from "#dashboard/flags/editor/next-focus.ts";
import { unknownText } from "#dashboard/flags/rules/unknown-text.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { changeTo, editTo, fieldFor } from "./condition-part.ts";
import type { ConditionOptions } from "./condition-part.ts";
import {
  operatorItems,
  operatorOf,
  takesSeveral,
  withOperator,
} from "./operator-choices.ts";

interface NotedOptions extends ConditionOptions<AttributeCondition> {
  readonly note: string;
}

const AttributeField = (
  html: EditorHtml,
  view: EditorView,
  options: NotedOptions
) => {
  const { i18n, model } = view;
  const { condition, note } = options;
  const { text } = editorTexts(i18n);
  const { place, ...part } = fieldFor(view, options)("attribute");

  const suggested = Arr.map(suggestedAttributes(view, condition), (one) => {
    const { attribute, id, kind } = one;
    const isOther = kind !== condition.kind;

    return {
      ...one,
      label: writeTexts([attribute]),
      note: isOther ? kind : undefined,
      searched: isOther ? `${kind}.${attribute}` : undefined,
      value: id,
    };
  });

  return SuggestField(html, {
    ...part,
    note,
    closeLabel: text("attributeList.close"),
    element: nextField(html, view, place).input,
    isOpen: model.openList === place.field,
    items: suggested,
    label: text("attribute"),
    listLabel: text("attributeList.label"),
    onPick: (picked) =>
      changeTo(
        options,
        Arr.findFirst(suggested, ({ value }) => value === picked).pipe(
          Option.match({
            onNone: () => condition,
            onSome: ({ attribute, kind }) => ({
              ...condition,
              kind,
              attribute: writeTexts([attribute]),
            }),
          })
        )
      ),
    onToggle: (isOpen) =>
      EditorMessage.ToggledList({ isOpen, field: place.field }),
    onUpdate: (attribute, isOpen) =>
      EditorMessage.TypedAttribute({
        edit: editTo(options, { ...condition, attribute }, "attribute"),
        field: place.field,
        isOpen,
      }),
    value: condition.attribute,
  });
};

const KnownValues = (
  html: EditorHtml,
  { i18n, known }: EditorView,
  options: ConditionOptions<AttributeCondition>
) => {
  const { condition } = options;
  const { text } = editorTexts(i18n);

  const wordsFor = (value: string) => {
    if (value === "true" || value === "false") {
      return {
        label: text(
          value === "true" ? "attributeList.yes" : "attributeList.no"
        ),
        note: value,
      };
    }

    return { label: value };
  };

  const choices = Arr.map(valueChoices(known, condition), (choice) => ({
    ...choice,
    ...wordsFor(choice.value),
  }));

  return (
    Arr.isReadonlyArrayNonEmpty(choices) &&
    html.div.class("max-h-44 overflow-y-auto overscroll-contain").children(
      Choices(html, {
        isLabelHidden: true,
        items: choices,
        label: text("attributeList.values"),
        onPick: (value) =>
          changeTo(options, {
            ...condition,
            text: toggleValues(condition.text, value),
          }),
      })
    )
  );
};

const ValueFields = (
  html: EditorHtml,
  view: EditorView,
  options: NotedOptions
) => {
  const { condition, note } = options;
  const { operator, text: value } = condition;
  const { text } = editorTexts(view.i18n);
  const { place, ...part } = fieldFor(view, options)("value");

  const field = {
    ...part,
    onUpdate: (written: string) =>
      changeTo(options, { ...condition, text: written }, "value"),
    value,
  };

  if (!takesSeveral(operator)) {
    return TextField(html, {
      ...field,
      element: nextField(html, view, place).input.attr("inputmode", "decimal"),
      label: text("value"),
    });
  }

  const email = emailNote(view, value);

  return html.div
    .key("values")
    .class("grid content-start gap-2")
    .children(
      TextAreaField(html, {
        ...field,
        element: nextField(html, view, place).area,
        hint: text("valueHint"),
        isLow: true,
        label: text("values"),
        ...(email.note === "" ? { note } : email),
      }),
      KnownValues(html, view, options)
    );
};

/** The fields of a condition about an attribute. They offer what apps describe, and take everything else too. */
export const AttributeFields = (
  html: EditorHtml,
  view: EditorView,
  options: ConditionOptions<AttributeCondition>
) => {
  const { i18n, known } = view;
  const { condition } = options;
  const { text } = editorTexts(i18n);
  const partOf = fieldFor(view, options);
  const kindPart = partOf("kind");

  const unknown = unknownPart(
    known,
    condition,
    Arr.findFirst(
      ["attribute", "kind", "value"] as const,
      (part) => partOf(part).place.field === view.model.typing
    ).pipe(Option.getOrUndefined)
  );

  const noteFor = (isAbout: (part: UnknownPart) => boolean) =>
    Option.filter(unknown, isAbout).pipe(
      Option.map((part) => unknownText(i18n, part)),
      Option.getOrElse(() => "")
    );

  return [
    TextField(html, {
      ...kindPart,
      element: nextField(html, view, kindPart.place).input.attr(
        "list",
        "known-kinds"
      ),
      label: text("kind"),
      onUpdate: (kind) => changeTo(options, { ...condition, kind }, "kind"),
      value: condition.kind,
    }),
    AttributeField(html, view, {
      ...options,
      note: noteFor(({ type }) => type === "attribute"),
    }),
    SelectField(html, {
      isLabelHidden: options.index > 0,
      items: operatorItems(i18n, condition, knownFor(known, condition)),
      key: "operator",
      label: text("operator"),
      note: noteFor(({ type }) => type === "operator"),
      onPick: (picked) => changeTo(options, withOperator(condition, picked)),
      value: operatorOf(condition),
    }),
    condition.operator !== "exists" &&
      ValueFields(html, view, {
        ...options,
        note: noteFor(({ type }) => type === "quotes" || type === "values"),
      }),
  ];
};
