import { nobody } from "@louver/contracts/flag/maintainer";
import type { UserSchema } from "@louver/contracts/user/user";
import { SelectField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../i18n.ts";
import { FlagForm } from "../flag-form.ts";
import type { FlagFormState } from "../flag-form.ts";

const noId = "";

/** Who looks after a flag. Somebody who left stays in the list as long as they have the flag. */
export const MaintainerField = <M>(
  html: Html.H<M>,
  options: {
    readonly form: FlagFormState;
    readonly i18n: Translator;
    readonly onEdit: (edit: typeof FlagForm.Edit.Type) => M;
    readonly people: readonly (typeof UserSchema.Type)[];
  }
) => {
  const { form, i18n, onEdit, people } = options;
  const { maintainerId } = form;

  const isKnown =
    maintainerId === null || Arr.some(people, ({ id }) => id === maintainerId);

  return SelectField(html, {
    items: [
      { label: i18n.text("flag.facts.nobody"), value: noId },
      ...(isKnown
        ? []
        : [{ label: i18n.text("people.unknown"), value: maintainerId }]),
      ...Arr.map(people, ({ id, name }) => ({ label: name, value: id })),
    ],
    key: "maintainer",
    label: i18n.text("details.part.maintainer"),
    onPick: (picked) =>
      onEdit(
        FlagForm.Edit.PickedMaintainer({
          maintainerId: Arr.findFirst(people, ({ id }) => id === picked).pipe(
            Option.map(({ id }) => id),
            Option.getOrElse(() => (picked === noId ? nobody : maintainerId))
          ),
        })
      ),
    value: maintainerId ?? noId,
  });
};
