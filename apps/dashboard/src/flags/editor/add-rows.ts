import { Button, LinkButton } from "@louver/ui/button";
import { SelectField, TextAreaField, TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";

import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { isKind } from "../../flag-config/targets/targets.ts";
import type { TargetSchema } from "../../flag-config/targets/targets.ts";
import { editorTexts } from "../../texts/areas/editor/editor-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { variantName } from "../variant-words.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { buttonNames, nextButton, nextField } from "./next-focus.ts";
import { emptyCondition, segmentCondition } from "./rule-fields.ts";

/** The name of the field for the key of a new exception. */
export const targetField = "new-target";

const inForm = (field: string) => ({ field, row: targetField });

/** What the form for new targets asks for, and how a person opens it. */
export interface TargetFormOptions {
  /** The text of the button that opens the form and of the one that sends it. */
  readonly add: string;
  readonly hint: string;
  /** Whether the field for the key takes several keys. */
  readonly isForSeveral: boolean;
  readonly keyLabel: string;
  /** What the field for the key says while it has none. */
  readonly missing: string;
  /** What a filled form changes, or nothing while it has no key. */
  readonly toEdit: (
    target: typeof TargetSchema.Type
  ) => Option.Option<typeof ConfigEdit.Type>;
  readonly variantLabel: string;
}

/** The form for one key with a variant of its own. */
export const oneTarget = (i18n: Translator) =>
  ({
    add: editorTexts(i18n).text("addTarget"),
    hint: editorTexts(i18n).text("targetHint"),
    isForSeveral: false,
    keyLabel: editorTexts(i18n).text("targetKey"),
    missing: editorTexts(i18n).text("targetMissing"),
    toEdit: (target) =>
      Option.map(
        Option.liftPredicate(Str.trim(target.key), Str.isNonEmpty),
        (key) => ConfigEdit.AddedTarget({ ...target, key })
      ),
    variantLabel: editorTexts(i18n).text("targetVariant"),
  }) satisfies TargetFormOptions;

const TargetForm = (
  html: EditorHtml,
  view: EditorView,
  {
    form,
    submit,
    target,
  }: {
    readonly form: TargetFormOptions;
    readonly submit: ReturnType<typeof nextButton>;
    readonly target: typeof TargetSchema.Type;
  }
) => {
  const { flag, i18n, model } = view;
  const { key, kind, variant } = target;

  const typed = (change: Partial<typeof TargetSchema.Type>) =>
    EditorMessage.TypedTarget({ target: { ...target, ...change } });

  const hasTried = Arr.contains(model.left, targetField);
  const edit = form.toEdit(target);
  const isMissing = hasTried && Option.isNone(edit);
  const isKindWrong = hasTried && !isKind(kind);

  const submitted = EditorMessage.SubmittedTarget({
    edit: Option.filter(edit, () => isKind(kind)),
  });

  const keyField = {
    error: isMissing ? form.missing : undefined,
    key: "target-key",
    label: form.keyLabel,
    onUpdate: (value: string) => typed({ key: value }),
    value: key,
  };

  return Form(html, {
    children: [
      html.p
        .class("mb-3 max-w-[60ch] text-pretty text-soft")
        .children(form.hint),
      html.div
        .class(
          "grid grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 @max-2xl/rules:grid-cols-2"
        )
        .children(
          TextField(html, {
            element: nextField(
              html,
              view,
              inForm("new-target/kind")
            ).input.attr("list", "known-kinds"),
            error: isKindWrong ? editorTexts(i18n).text("gap.kind") : undefined,
            key: "target-kind",
            label: editorTexts(i18n).text("kind"),
            onUpdate: (value) => typed({ kind: value }),
            value: kind,
          }),
          form.isForSeveral
            ? TextAreaField(html, {
                ...keyField,
                element: nextField(html, view, inForm(targetField))
                  .area.class("font-mono")
                  .on(
                    "keydown",
                    (pressed) =>
                      pressed.key === "Enter" &&
                      !pressed.shift &&
                      !pressed.composing
                        ? submitted
                        : undefined,
                    { preventDefault: true }
                  ),
                isLow: true,
              })
            : TextField(html, {
                ...keyField,
                element: nextField(html, view, inForm(targetField)).input.class(
                  "font-mono"
                ),
              }),
          SelectField(html, {
            items: Arr.map(flag.variants, ({ id }) => ({
              label: variantName(i18n, flag, id),
              value: id,
            })),
            key: "target-variant",
            label: form.variantLabel,
            onPick: (value) => typed({ variant: value }),
            value: variant,
          })
        ),
      html.div.class("mt-3 flex flex-wrap gap-1.5").children(
        Button(html, {
          element: submit,
          type: "submit",
          variant: "primary",
        }).children(form.add),
        Button(html, { onPress: EditorMessage.ToggledTarget() }).children(
          i18n.text("question.cancel")
        )
      ),
    ],
    onSubmit: submitted,
  });
};

/**
 * The end of the list, where a person adds a rule, or a target with the `form`. Its first button
 * gets the focus for the row `standsInFor`, in an editor where that row is no button.
 */
export const AddRows = (
  html: EditorHtml,
  view: EditorView,
  options: { readonly form: TargetFormOptions; readonly standsInFor?: string }
) => {
  const { form, standsInFor } = options;
  const { i18n, model } = view;

  const first =
    standsInFor === undefined
      ? html.button
      : nextButton(html, view, standsInFor);

  return html.div.class("border-b border-line px-4 py-2.5").children(
    Option.match(model.newTarget, {
      onNone: () =>
        html.div.class("-ms-3 flex flex-wrap gap-1.5").children(
          Button(html, {
            element: first,
            onPress: EditorMessage.PressedAddRule({
              condition: emptyCondition,
            }),
            variant: "quiet",
          }).children(Icon(html, "plus"), editorTexts(i18n).text("addRule")),
          Option.match(segmentCondition(view), {
            onNone: () =>
              view.segmentLinks !== undefined &&
              LinkButton(html, {
                href: view.segmentLinks.list,
                variant: "quiet",
              }).children(editorTexts(i18n).text("newSegment")),
            onSome: (condition) =>
              Button(html, {
                onPress: EditorMessage.PressedAddRule({ condition }),
                variant: "quiet",
              }).children(
                Icon(html, "plus"),
                editorTexts(i18n).text("addSegmentRule")
              ),
          }),
          Button(html, {
            element: nextButton(html, view, buttonNames.addTarget),
            onPress: EditorMessage.ToggledTarget(),
            variant: "quiet",
          }).children(Icon(html, "plus"), form.add)
        ),
      onSome: (target) =>
        TargetForm(html, view, { form, target, submit: first }),
    })
  );
};
