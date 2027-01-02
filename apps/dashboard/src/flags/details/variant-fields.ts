import { maxVariants, mostVariants } from "@louver/core/saved/limits";
import { Button, IconButton } from "@louver/ui/button";
import { SelectField, TextField } from "@louver/ui/field";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";

import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";
import { OwnVariants } from "#dashboard/flags/own-variants.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The button for one more variant. */
export const AddVariantButton = Html.ref("AddVariant", "button");

/** The input for the name of a variant, by the row of the variant. */
export const VariantNameInput = Html.ref("VariantName", "input");

const { Edit } = FlagForm;

const hintId = "variants-hint";

const limitId = "variants-limit";

const fewestRows = 2;

const rowLook =
  "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.25rem] gap-2 pointer-coarse:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.75rem]";

const mostRows = (now: FlagFormState | undefined) =>
  mostVariants(now?.variants.rows.length ?? 0);

/** How many variants have to go before the server takes the flag. `now` is what the server has. */
export const spareVariants = (
  { kind, variants }: FlagFormState,
  now: FlagFormState
) => (kind === "own" ? Math.max(0, variants.rows.length - mostRows(now)) : 0);

/** The fields for the variants of a flag, and which one the flag serves when it is on or off. */
export const VariantFields = <M>(
  html: Html.H<M>,
  options: {
    readonly form: FlagFormState;
    readonly i18n: Translator;
    /** What the server has, for a flag that is there. */
    readonly now?: FlagFormState | undefined;
    readonly onEdit: (edit: typeof Edit.Type) => M;
  }
) => {
  const { form, i18n, now, onEdit } = options;
  const { rows } = form.variants;
  const most = mostRows(now);
  const spare = rows.length - most;
  const isFull = spare >= 0;

  const limitText = () => {
    if (spare > 0) {
      return i18n.text("createFlag.variantsSpare", {
        most: `${most}`,
        spare: `${spare}`,
      });
    }

    return most > maxVariants
      ? i18n.text("createFlag.variantsKept", {
          kept: `${most}`,
          most: `${maxVariants}`,
        })
      : i18n.text("createFlag.variantsFull", { most: `${most}` });
  };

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
      value: `${form.variants[state]}`,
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
                  part === "name"
                    ? plain.ref(VariantNameInput.at(row.id))
                    : plain,
                error: OwnVariants.problem(form.variants, row, part).pipe(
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
          element: html.button
            .ref(AddVariantButton)
            .attr("aria-describedby", isFull ? limitId : undefined),
          isDisabled: isFull,
          onPress: onEdit(Edit.AddedVariant()),
          variant: "quiet",
        })
          .class("mt-2 -ms-2.5")
          .children(Icon(html, "plus"), i18n.text("createFlag.addVariant")),
        isFull && html.p.id(limitId).class("text-soft").children(limitText())
      ),
    html.div
      .class("grid grid-cols-2 gap-3")
      .children(Served("on"), Served("off"))
  );
};
