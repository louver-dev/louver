import { RadioList } from "@louver/ui/radio-list";
import type * as Html from "effect/ui/html/Html";

import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";

import { LimitsChange } from "./limits-form.ts";
import { ProjectsField } from "./projects-field.ts";
import type { LimitsOptions } from "./projects-field.ts";

/** Asks whether an assistant or a token can only read, and which projects it can use. */
export const LimitsFields = <M>(html: Html.H<M>, options: LimitsOptions<M>) => {
  const { form, i18n, onChange } = options;
  const texts = limitsTexts(i18n);

  return html.div.class("grid gap-4").children(
    RadioList(html, {
      items: [
        {
          hint: texts.text("readOnlyHint"),
          label: texts.text("readOnly"),
          value: "readOnly",
        },
        {
          hint: texts.text(form.hasAllProjects ? "fullHint" : "fullHintChosen"),
          label: texts.text("full"),
          value: "full",
        },
      ],
      label: texts.text("access"),
      name: "access",
      onPick: (picked) =>
        onChange(
          LimitsChange.PickedAccess({ readOnly: picked === "readOnly" })
        ),
      value: form.readOnly ? "readOnly" : "full",
    }),
    ProjectsField(html, options)
  );
};
