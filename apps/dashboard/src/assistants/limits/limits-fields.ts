import { ProjectIdSchema } from "@louver/contracts/id";
import { Check, CheckList } from "@louver/ui/choices";
import { ErrorText } from "@louver/ui/error-text";
import { RadioList } from "@louver/ui/radio-list";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { LimitsChange, LimitsForm, labelled } from "./limits-form.ts";
import type { LimitsFormState, Projects } from "./limits-form.ts";

/** Asks whether an assistant or a token can only read, and which projects it can use. */
export const LimitsFields = <M>(
  html: Html.H<M>,
  options: {
    readonly form: LimitsFormState;
    readonly i18n: Translator;
    readonly onChange: (change: typeof LimitsChange.Type) => M;
    readonly projects: Projects;
  }
) => {
  const { form, i18n, onChange, projects } = options;
  const texts = limitsTexts(i18n);

  const hasProjects = Arr.isReadonlyArrayNonEmpty(projects);

  const isMissing =
    form.isSubmitted && Option.isNone(LimitsForm.value(form, projects));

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
    (hasProjects || !form.hasAllProjects) &&
      html.fieldset
        .attr("aria-describedby", isMissing ? "limits-problem" : undefined)
        .class("min-w-0")
        .children(
          html.legend
            .class("mb-2 font-semibold")
            .children(texts.text("projects")),
          Check(html, {
            hint: texts.text("allProjectsHint"),
            isPicked: form.hasAllProjects,
            label: texts.text("allProjects"),
            onPick: onChange(LimitsChange.ToggledAllProjects()),
          }),
          hasProjects &&
            !form.hasAllProjects &&
            html.div
              .class("mt-2.5 rounded-md border border-field p-1")
              .children(
                CheckList(html, {
                  items: Arr.map(labelled(projects), ({ item, label }) => ({
                    label,
                    isPicked: Arr.contains(form.chosen, item.id),
                    value: item.id,
                  })),
                  onPick: (id) =>
                    onChange(
                      LimitsChange.ToggledProject({
                        id: ProjectIdSchema.make(id),
                      })
                    ),
                })
              ),
          ErrorText(html)
            .id("limits-problem")
            .class("mt-2")
            .children(isMissing && texts.text("noProject"))
        )
  );
};
