import { Check, Choices } from "@louver/ui/choices";
import { TextAreaField, TextField } from "@louver/ui/field";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../i18n.ts";
import { NewFlag } from "../new-flag.ts";
import type { NewFlagField, NewFlagState } from "../new-flag.ts";
import { VariantFields } from "./variant-fields.ts";

const { Edit } = NewFlag;

/** Everything a person fills in for a new flag. */
export const NewFlagFields = <M>(
  html: Html.H<M>,
  options: {
    readonly flag: NewFlagState;
    readonly i18n: Translator;
    readonly onEdit: (edit: typeof Edit.Type) => M;
  }
) => {
  const { flag, i18n, onEdit } = options;

  const Typed = (field: NewFlagField) => ({
    error: NewFlag.problem(flag, field).pipe(
      Option.map((problem) => i18n.text(`createFlag.${problem}`)),
      Option.getOrUndefined
    ),
    key: field,
    label: i18n.text(`createFlag.${field}`),
    onUpdate: (text: string) => onEdit(Edit.Typed({ field, text })),
    value: flag.fields.values[field],
  });

  const Kind = (kind: NewFlagState["kind"]) => ({
    isPicked: flag.kind === kind,
    label: i18n.text(`createFlag.kind.${kind}`),
    value: kind,
  });

  return [
    TextField(html, {
      ...Typed("name"),
      element: html.input.attr("autocomplete", "off"),
    }),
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
    Choices(html, {
      items: [Kind("toggle"), Kind("own")],
      label: i18n.text("createFlag.kind.label"),
      name: "new-flag-kind",
      onPick: (kind) =>
        onEdit(Edit.PickedKind({ kind: kind === "own" ? "own" : "toggle" })),
    }),
    flag.kind === "own"
      ? VariantFields(html, options)
      : html.p
          .class("-mt-2 text-soft")
          .children(i18n.text("createFlag.kind.toggleHint")),
    Check(html, {
      hint: i18n.text("createFlag.clientSideHint"),
      isPicked: flag.isClientSide,
      label: i18n.text("createFlag.clientSide"),
      onPick: onEdit(Edit.ToggledClientSide()),
    }),
  ];
};
