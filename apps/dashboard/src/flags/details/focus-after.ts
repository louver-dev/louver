import * as Arr from "effect/Array";
import * as Command from "effect/ui/Command";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";

import { TagsInput } from "./tags-field.ts";
import { AddVariantButton, VariantNameInput } from "./variant-fields.ts";

/** Moves the focus to the button below the variants, which also says if there are too many. */
export const focusAddVariant = HtmlCommand.Focus.make({
  ref: AddVariantButton,
}).pipe(Command.asNoop);

/**
 * Where the focus goes when an edit adds or takes away what had it: into a new variant, beside the
 * variants after one is gone, and back to the tags after a suggestion. After every other edit it
 * stays where it is. The state is the one before the edit.
 */
export const focusAfter = (
  { model }: { readonly model: { readonly form: FlagFormState } },
  edit: typeof FlagForm.Edit.Type
) =>
  FlagForm.Edit.matchOrElse(
    edit,
    {
      AddedVariant: () => {
        const { id } = Arr.lastNonEmpty(
          FlagForm.edit(edit)(model.form).variants.rows
        );

        return [
          HtmlCommand.Focus.make({ ref: VariantNameInput.at(id) }).pipe(
            Command.asNoop
          ),
        ];
      },
      RemovedVariant: () => [focusAddVariant],
      TookTag: () => [
        HtmlCommand.Focus.make({ ref: TagsInput }).pipe(Command.asNoop),
      ],
    },
    () => []
  );
