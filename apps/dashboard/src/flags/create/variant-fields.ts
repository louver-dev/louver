import { Button, IconButton } from "@louver/ui/button";
import { SelectField, TextField } from "@louver/ui/field";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import type { Translator } from "../../i18n.ts";
import { NewFlag } from "../new-flag.ts";
import type { NewFlagState } from "../new-flag.ts";
import { OwnVariants } from "../own-variants.ts";

const AddButton = Html.ref("AddVariant", "button");

const NameInput = Html.ref("VariantName", "input");

const { Edit } = NewFlag;

const hintId = "variants-hint";

const fewestRows = 2;

const rowLook =
  "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.25rem] gap-2 pointer-coarse:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.75rem]";

/** Puts the focus into a new row, and beside the rows after one is gone. */
export const focusAfter = (
  { variants }: NewFlagState,
  edit: typeof Edit.Type
) =>
  Edit.matchOrElse(
    edit,
    {
      AddedVariant: () => {
        const { id } = Arr.lastNonEmpty(variants.rows);

        return Option.some(
          HtmlCommand.Focus.make({ ref: NameInput.at(id) }).pipe(Command.asNoop)
        );
      },
      RemovedVariant: () =>
        Option.some(
          HtmlCommand.Focus.make({ ref: AddButton }).pipe(Command.asNoop)
        ),
    },
    () => Option.none()
  );

/** The fields for the variants of a new flag, and which one the flag serves when it is on or off. */
export const VariantFields = <M>(
  html: Html.H<M>,
  options: {
    readonly flag: NewFlagState;
    readonly i18n: Translator;
    readonly onEdit: (edit: typeof Edit.Type) => M;
  }
) => {
  const { flag, i18n, onEdit } = options;
  const { rows } = flag.variants;

  const plain = html.input
    .attrs({
      autocapitalize: "none",
      autocomplete: "off",
      autocorrect: "off",
      spellcheck: "false",
    })
    .class("font-mono");

  const Served = (state: typeof OwnVariants.State.Type) =>
    SelectField(html, {
      key: `served-${state}`,
      items: Arr.map(rows, ({ id, name }, index) => ({
        label: Str.isEmpty(name)
          ? i18n.text("createFlag.variant", { number: `${index + 1}` })
          : name,
        value: `${id}`,
      })),
      label: i18n.text(`createFlag.served.${state}`),
      onPick: (row) => onEdit(Edit.PickedServed({ row: Number(row), state })),
      value: `${flag.variants[state]}`,
    });

  return html.div.class("grid gap-4").children(
    html.fieldset
      .attr("aria-describedby", hintId)
      .class("min-w-0")
      .children(
        html.legend
          .class("font-semibold")
          .children(i18n.text("createFlag.variants")),
        html.p
          .id(hintId)
          .class("mb-2 text-soft")
          .children(i18n.text("createFlag.variantsHint")),
        html.div.class("grid gap-2").children(
          html.div
            .attr("aria-hidden", "true")
            .class(rowLook, "text-sm text-soft")
            .children(
              html.span.children(i18n.text("createFlag.name")),
              html.span.children(i18n.text("createFlag.value"))
            ),
          Arr.map(rows, (row, index) => {
            const number = `${index + 1}`;

            const Part = (part: typeof OwnVariants.Part.Type) =>
              TextField(html, {
                element:
                  part === "name" ? plain.ref(NameInput.at(row.id)) : plain,
                error: OwnVariants.problem(flag.variants, row, part).pipe(
                  Option.map((problem) => i18n.text(`createFlag.${problem}`)),
                  Option.getOrUndefined
                ),
                isLabelHidden: true,
                key: `${part}-${row.id}`,
                label: i18n.text(`createFlag.${part}Of`, { number }),
                onUpdate: (text) =>
                  onEdit(Edit.TypedVariant({ row: row.id, part, text })),
                value: row[part],
              });

            return html.div
              .key(`${row.id}`)
              .class(rowLook, "items-start")
              .children(
                Part("name"),
                Part("value"),
                rows.length > fewestRows &&
                  IconButton(html, {
                    icon: "close",
                    label: i18n.text("createFlag.removeVariant", { number }),
                    onPress: onEdit(Edit.RemovedVariant({ row: row.id })),
                  })
              );
          })
        ),
        Button(html, {
          element: html.button.ref(AddButton),
          onPress: onEdit(Edit.AddedVariant()),
          variant: "quiet",
        })
          .class("mt-2 -ms-2.5")
          .children(Icon(html, "plus"), i18n.text("createFlag.addVariant"))
      ),
    html.div
      .class("grid grid-cols-2 gap-3")
      .children(Served("on"), Served("off"))
  );
};
