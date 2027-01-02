import { Check, Choices } from "@louver/ui/choices";
import { TextAreaField, TextField } from "@louver/ui/field";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type {
  FlagFormField,
  FlagFormState,
} from "#dashboard/flags/flag-form.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { VariantFields } from "./variant-fields.ts";

const { Edit } = FlagForm;

/**
 * Everything a person fills in for a flag. A new flag has a key to choose, and one that is there
 * already has `existing` fields instead.
 */
export const FlagFields = <M, E extends View.Children<M> = never>(
  html: Html.H<M>,
  options: {
    readonly existing?: E | undefined;
    readonly form: FlagFormState;
    readonly i18n: Translator;
    /** What the server has, for a flag that is there. */
    readonly now?: FlagFormState | undefined;
    readonly onEdit: (edit: typeof Edit.Type) => M;
  }
) => {
  const { existing, form, i18n, onEdit } = options;

  const Typed = (field: FlagFormField) => ({
    error: FlagForm.problem(form, field).pipe(
      Option.map((problem) => i18n.text(`createFlag.${problem}`)),
      Option.getOrUndefined
    ),
    key: field,
    label: i18n.text(`createFlag.${field}`),
    onUpdate: (text: string) => onEdit(Edit.Typed({ field, text })),
    value: form.fields.values[field],
  });

  const Kind = (kind: FlagFormState["kind"]) => ({
    isPicked: form.kind === kind,
    label: i18n.text(`createFlag.kind.${kind}`),
    value: kind,
  });

  return [
    TextField(html, {
      ...Typed("name"),
      element: html.input.attr("autocomplete", "off"),
    }),
    existing === undefined &&
      TextField(html, {
        ...Typed("key"),
        element: html.input
          .attrs({
            autocapitalize: "none",
            autocomplete: "off",
            autocorrect: "off",
            spellcheck: "false",
          })
          .class("font-mono"),
        hint: i18n.text("createFlag.keyHint"),
      }),
    TextAreaField(html, {
      ...Typed("description"),
      hint: i18n.text("createFlag.optional"),
    }),
    existing !== undefined && html.div.class("grid gap-4").children(existing),
    Choices(html, {
      items: [Kind("toggle"), Kind("own")],
      label: i18n.text("createFlag.kind.label"),
      name: "flag-kind",
      onPick: (kind) =>
        onEdit(Edit.PickedKind({ kind: kind === "own" ? "own" : "toggle" })),
    }),
    form.kind === "own"
      ? VariantFields(html, options)
      : html.p
          .class("-mt-2 text-soft")
          .children(i18n.text("createFlag.kind.toggleHint")),
    Check(html, {
      hint: i18n.text("createFlag.clientSideHint"),
      isPicked: form.isClientSide,
      label: i18n.text("createFlag.clientSide"),
      onPick: onEdit(Edit.ToggledClientSide()),
    }),
  ];
};
