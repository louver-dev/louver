import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { FlagForm } from "../flag-form.ts";
import type { FlagFormState } from "../flag-form.ts";
import { TagsInput } from "./tags-field.ts";
import { AddVariantButton, VariantNameInput } from "./variant-fields.ts";

const StayPut = Command.make("StayPut", {}, () =>
  Effect.succeed(Component.noop)
);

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

        return HtmlCommand.Focus.make({ ref: VariantNameInput.at(id) }).pipe(
          Command.asNoop
        );
      },
      RemovedVariant: () =>
        HtmlCommand.Focus.make({ ref: AddVariantButton }).pipe(Command.asNoop),
      TookTag: () =>
        HtmlCommand.Focus.make({ ref: TagsInput }).pipe(Command.asNoop),
    },
    () => StayPut.make()
  );
