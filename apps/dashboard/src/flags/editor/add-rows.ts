import { Button } from "@louver/ui/button";
import { SelectField, TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";

import { isKind } from "../../flag-config/targets.ts";
import type { TargetSchema } from "../../flag-config/targets.ts";
import { variantName } from "../variant-words.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { FocusWhenFresh } from "./focus-when-fresh.ts";
import { emptyCondition, segmentCondition } from "./rule-fields.ts";

/** The button "Add rule". It gets the focus when the open rule goes away. */
export const AddRuleButton = Html.ref("AddRuleButton", "button");

/** The name of the field for the key of a new exception. */
export const targetField = "new-target";

const TargetForm = (
  html: EditorHtml,
  { flag, i18n, model }: EditorView,
  target: typeof TargetSchema.Type
) => {
  const { key, kind, variant } = target;

  const typed = (change: Partial<typeof TargetSchema.Type>) =>
    EditorMessage.TypedTarget({ target: { ...target, ...change } });

  const plain = html.input.attrs({
    autocapitalize: "none",
    autocomplete: "off",
    autocorrect: "off",
    spellcheck: "false",
  });

  const hasTried = Arr.contains(model.left, targetField);
  const isMissing = hasTried && Str.isEmpty(Str.trim(key));
  const isKindWrong = hasTried && !isKind(kind);

  return Form(html, {
    children: [
      html.p
        .class("mb-3 max-w-[60ch] text-pretty text-soft")
        .children(i18n.text("editor.targetHint")),
      html.div
        .class(
          "grid grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 @max-2xl/rules:grid-cols-2"
        )
        .children(
          TextField(html, {
            element: plain.attr("list", "known-kinds"),
            error: isKindWrong ? i18n.text("editor.gap.kind") : undefined,
            key: "target-kind",
            label: i18n.text("editor.kind"),
            onUpdate: (value) => typed({ kind: value }),
            value: kind,
          }),
          TextField(html, {
            element: plain
              .class("font-mono")
              .onMount(FocusWhenFresh({ isFresh: true })),
            error: isMissing ? i18n.text("editor.targetMissing") : undefined,
            key: "target-key",
            label: i18n.text("editor.targetKey"),
            onUpdate: (value) => typed({ key: value }),
            value: key,
          }),
          SelectField(html, {
            items: Arr.map(flag.variants, ({ id }) => ({
              label: variantName(i18n, flag, id),
              value: id,
            })),
            key: "target-variant",
            label: i18n.text("editor.targetVariant"),
            onPick: (value) => typed({ variant: value }),
            value: variant,
          })
        ),
      html.div
        .class("mt-3 flex flex-wrap gap-1.5")
        .children(
          Button(html, { type: "submit", variant: "primary" }).children(
            i18n.text("editor.addTarget")
          ),
          Button(html, { onPress: EditorMessage.ToggledTarget() }).children(
            i18n.text("question.cancel")
          )
        ),
    ],
    onSubmit: EditorMessage.SubmittedTarget(),
  });
};

/** The end of the list, where a person adds a rule or an exception for one person. */
export const AddRows = (html: EditorHtml, view: EditorView) => {
  const { i18n, model } = view;

  return html.div.class("border-b border-line px-4 py-2.5").children(
    Option.match(model.newTarget, {
      onNone: () =>
        html.div.class("-ms-3 flex flex-wrap gap-1.5").children(
          Button(html, {
            element: html.button.ref(AddRuleButton),
            onPress: EditorMessage.PressedAddRule({
              condition: emptyCondition,
            }),
            variant: "quiet",
          }).children(Icon(html, "plus"), i18n.text("editor.addRule")),
          Option.match(segmentCondition(view), {
            onNone: () => false,
            onSome: (condition) =>
              Button(html, {
                onPress: EditorMessage.PressedAddRule({ condition }),
                variant: "quiet",
              }).children(
                Icon(html, "plus"),
                i18n.text("editor.addSegmentRule")
              ),
          }),
          Button(html, {
            onPress: EditorMessage.ToggledTarget(),
            variant: "quiet",
          }).children(Icon(html, "plus"), i18n.text("editor.addTarget"))
        ),
      onSome: (target) => TargetForm(html, view, target),
    })
  );
};
