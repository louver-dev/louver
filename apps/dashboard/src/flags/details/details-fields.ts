import type { VariantInUse } from "@louver/contracts/flag/flag";
import type { ProjectId } from "@louver/contracts/id";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { ErrorText } from "@louver/ui/error-text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";

import { OthersNote } from "#dashboard/components/form/others-note.ts";
import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { UsesNote } from "./details-notes.ts";
import { FlagFields } from "./flag-fields.ts";
import { MaintainerField } from "./maintainer-field.ts";
import type { FormPartSchema } from "./rebase-form.ts";
import { TagsField } from "./tags-field.ts";

const Notes = Html.ref("DetailsNotes", "div");

/** Brings into view what the person has to know before they save. */
export const showNotes = HtmlCommand.ScrollIntoView.make({
  options: { block: "nearest" },
  ref: Notes,
}).pipe(Command.asNoop);

/** What a person can change about a flag that is there, with everything that they have to know before they save. */
export const DetailsFields = <M>(
  html: Html.H<M>,
  options: {
    /** What this person and somebody else changed, or nothing if nobody else saved. */
    readonly contested: Option.Option<readonly (typeof FormPartSchema.Type)[]>;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly form: FlagFormState;
    readonly i18n: Translator;
    /** Whether the person has changed something since the save that just ended. */
    readonly isPartlySaved: boolean;
    readonly now: FlagFormState;
    readonly onEdit: (edit: typeof FlagForm.Edit.Type) => M;
    /** The people that the flag mentions. */
    readonly people: typeof MentionedPeopleSchema.Type;
    readonly projectId: ProjectId;
    /** Why the server did not save. */
    readonly refusal: Option.Option<string>;
    readonly tags: readonly string[];
    readonly uses: VariantInUse["uses"];
  }
) => {
  const { contested, form, i18n, isPartlySaved, now } = options;
  const { onEdit, people, projectId, refusal, uses } = options;

  const valueNow = (part: typeof FormPartSchema.Type) => {
    if (part === "clientSide" || part === "variants") {
      return Option.none();
    }

    return Option.some(
      part === "maintainer"
        ? nameOf(people, i18n)(now.maintainerId)
        : now.fields.values[part]
    );
  };

  return [
    ...FlagFields(html, {
      ...options,
      existing: [
        TagsField(html, options),
        MaintainerField(html, {
          i18n,
          people,
          projectId,
          isRefused: FlagForm.isMaintainerRefused(form),
          now: now.maintainerId,
          onPick: (maintainerId) =>
            onEdit(FlagForm.Edit.PickedMaintainer({ maintainerId })),
          value: form.maintainerId,
        }),
      ],
      form,
    }),
    html.div
      .ref(Notes)
      .class("grid gap-3")
      .children(
        html.div
          .attr("role", "status")
          .class("grid gap-3 empty:hidden")
          .children(
            isPartlySaved && html.p.children(i18n.text("details.savedPartly")),
            Option.match(contested, {
              onNone: () => false,
              onSome: (parts) =>
                OthersNote(html, {
                  i18n,
                  contested: Arr.map(parts, (part) => ({
                    label: i18n.text(`details.part.${part}`),
                    now: valueNow(part),
                  })),
                }),
            })
          ),
        Arr.isReadonlyArrayNonEmpty(uses) && UsesNote(html, options),
        ErrorText(html).children(Option.getOrUndefined(refusal))
      ),
  ];
};
