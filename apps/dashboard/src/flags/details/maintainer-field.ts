import { nobody } from "@louver/contracts/flag/maintainer";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import { SelectField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const noId = "";

/** Who looks after a flag. The one who has it now stays in the list, even after they left the project. */
export const MaintainerField = <M>(
  html: Html.H<M>,
  options: {
    readonly form: FlagFormState;
    readonly i18n: Translator;
    readonly maintainers: readonly (typeof OtherUserSchema.Type)[];
    readonly now: FlagFormState;
    readonly onEdit: (edit: typeof FlagForm.Edit.Type) => M;
    readonly people: readonly (typeof OtherUserSchema.Type)[];
  }
) => {
  const { form, i18n, maintainers, now, onEdit, people } = options;

  const known = Arr.map(maintainers, ({ id }) => id);

  const chosen = Arr.filter(
    [now.maintainerId, form.maintainerId],
    (id) => id !== nobody
  );

  const ids = [...Arr.difference(Arr.dedupe(chosen), known), ...known];

  return SelectField(html, {
    error: FlagForm.isMaintainerRefused(form)
      ? i18n.text("details.maintainerRefused")
      : undefined,
    items: [
      { label: i18n.text("flag.facts.nobody"), value: noId },
      ...Arr.map(ids, (id) => ({
        label: nameOf(people, i18n)(id),
        value: id,
      })),
    ],
    key: "maintainer",
    label: i18n.text("details.part.maintainer"),
    onPick: (picked) =>
      onEdit(
        FlagForm.Edit.PickedMaintainer({
          maintainerId: picked === noId ? nobody : picked,
        })
      ),
    value: form.maintainerId ?? noId,
  });
};
