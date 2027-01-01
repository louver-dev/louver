import { Button, LinkButton } from "@louver/ui/button";
import { SelectField, TextAreaField, TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { hasEmail } from "#dashboard/domain/has-email.ts";
import { readTexts } from "#dashboard/domain/written-values.ts";
import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { isKind } from "#dashboard/flag-config/targets/targets.ts";
import type { TargetSchema } from "#dashboard/flag-config/targets/targets.ts";
import { variantItems } from "#dashboard/flags/variant-words.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { buttonNames, nextButton, nextField } from "./next-focus.ts";
import { emptyCondition, emptySegmentCondition } from "./rule-fields.ts";

/** The name of the field for the key of a new exception. */
export const targetField = "new-target";

const inForm = (field: string) => ({ field, row: targetField });

const TargetFormElement = Html.ref("TargetForm", "form");

/** Sends the form for new targets, as its button does. */
export const submitTargetForm = HtmlCommand.requestSubmit(
  TargetFormElement,
  () => Component.noop
);

/** The texts of the form for new targets, and of the button that opens it. */
export interface TargetFormOptions {
  /** The text of the button that opens the form and of the one that sends it. */
  readonly add: string;
  readonly hint: string;
  readonly keyLabel: string;
  /** What the field for the keys says while it has none. */
  readonly missing: string;
  readonly variantLabel: string;
}

/** The form for keys with a variant of their own. */
export const exceptionForm = (i18n: Translator) =>
  ({
    add: editorTexts(i18n).text("addTarget"),
    hint: editorTexts(i18n).text("targetHint"),
    keyLabel: editorTexts(i18n).text("targetKey"),
    missing: editorTexts(i18n).text("targetMissing"),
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

  const edit = Option.map(
    Option.liftPredicate(readTexts(key), Arr.isReadonlyArrayNonEmpty),
    (keys) => ConfigEdit.AddedTargets({ keys, kind, variant })
  );

  const isMissing = hasTried && Option.isNone(edit);
  const isKindWrong = hasTried && !isKind(kind);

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
          TextAreaField(html, {
            element: nextField(html, view, inForm(targetField))
              .area.class("font-mono")
              .on(
                "keydown",
                (pressed) =>
                  pressed.key === "Enter" &&
                  !pressed.shift &&
                  !pressed.composing
                    ? EditorMessage.PressedEnter()
                    : undefined,
                { preventDefault: true }
              ),
            error: isMissing ? form.missing : undefined,
            isLow: true,
            key: "target-key",
            label: form.keyLabel,
            note: hasEmail(key) ? editorTexts(i18n).text("emailNote") : "",
            onUpdate: (value) => typed({ key: value }),
            value: key,
          }),
          SelectField(html, {
            items: variantItems(i18n, flag),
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
    element: html.form.ref(TargetFormElement).attr("aria-label", form.add),
    onSubmit: EditorMessage.SubmittedTarget({
      edit: Option.filter(edit, () => isKind(kind)),
    }),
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
          view.segmentScope !== undefined &&
            (view.segmentScope.hasSegments
              ? Button(html, {
                  onPress: EditorMessage.PressedAddRule({
                    condition: emptySegmentCondition,
                  }),
                  variant: "quiet",
                }).children(
                  Icon(html, "plus"),
                  editorTexts(i18n).text("addSegmentRule")
                )
              : LinkButton(html, {
                  href: view.segmentScope.list,
                  variant: "quiet",
                }).children(editorTexts(i18n).text("newSegment"))),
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
