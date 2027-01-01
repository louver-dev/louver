import { ProjectIdSchema } from "@louver/contracts/id";
import { Check, CheckList } from "@louver/ui/choices";
import { ErrorText } from "@louver/ui/error-text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { RetryButton } from "#dashboard/components/page-state/retry-button.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { LimitsChange, LimitsForm, labelled } from "./limits-form.ts";
import type {
  LimitsFormState,
  LoadedProjects,
  Projects,
} from "./limits-form.ts";

export interface LimitsOptions<M> {
  readonly form: LimitsFormState;
  readonly i18n: Translator;
  readonly onChange: (change: typeof LimitsChange.Type) => M;
  /** The message for `Try again`, when the projects did not load. */
  readonly onRetry: M;
  readonly projects: LoadedProjects;
}

const LoadNote = <M>(
  html: Html.H<M>,
  { i18n, onRetry, projects: { hasFailed, isWaiting } }: LimitsOptions<M>
) => {
  const texts = limitsTexts(i18n);

  return hasFailed
    ? html.div
        .key("failed")
        .class("flex flex-wrap items-center gap-3")
        .children(
          html.p
            .attr("role", "alert")
            .class("text-pretty")
            .children(texts.text("projectsFailed")),
          RetryButton(html, {
            onEmit: { Retried: () => onRetry },
            props: { isBusy: isWaiting },
          })
        )
    : html.p
        .key("loading")
        .attr("role", "status")
        .class("text-soft")
        .children(texts.text("projectsLoading"));
};

const Missing = <M>(html: Html.H<M>, options: LimitsOptions<M>) =>
  html.div.children(
    html.p
      .class("mb-2 font-semibold")
      .children(limitsTexts(options.i18n).text("projects")),
    LoadNote(html, options)
  );

const Choice = <M>(
  html: Html.H<M>,
  rows: Projects,
  options: LimitsOptions<M>
) => {
  const { form, i18n, onChange, projects } = options;
  const texts = limitsTexts(i18n);
  const hidden = LimitsForm.hiddenIn(form, rows);

  const isMissing =
    form.isSubmitted &&
    projects.isCurrent &&
    Option.isNone(LimitsForm.value(form, projects));

  return html.fieldset
    .attr("aria-describedby", isMissing ? "limits-problem" : undefined)
    .class("min-w-0")
    .children(
      html.legend.class("mb-2 font-semibold").children(texts.text("projects")),
      Check(html, {
        hint: texts.text("allProjectsHint"),
        isPicked: form.hasAllProjects,
        label: texts.text("allProjects"),
        onPick: onChange(LimitsChange.ToggledAllProjects()),
      }),
      Arr.isReadonlyArrayNonEmpty(rows) &&
        !form.hasAllProjects &&
        html.div.class("mt-2.5 rounded-md border border-field p-1").children(
          CheckList(html, {
            items: Arr.map(labelled(rows), ({ item, label }) => ({
              label,
              isPicked: Arr.contains(form.chosen, item.id),
              value: item.id,
            })),
            onPick: (id) =>
              onChange(
                LimitsChange.ToggledProject({ id: ProjectIdSchema.make(id) })
              ),
          })
        ),
      hidden > 0 &&
        html.p
          .class("mt-2 text-pretty text-soft")
          .children(texts.text("hiddenProjects", { count: hidden })),
      !projects.isCurrent &&
        html.div.class("mt-2").children(LoadNote(html, options)),
      ErrorText(html)
        .id("limits-problem")
        .class("mt-2")
        .children(isMissing && texts.text("noProject"))
    );
};

/** Asks which projects an assistant or a token can use. Until the projects are there, or while they can be too old, it says so. A user without projects has nothing to choose, and sees nothing of it. */
export const ProjectsField = <M>(html: Html.H<M>, options: LimitsOptions<M>) =>
  Option.match(options.projects.rows, {
    onNone: () => Missing(html, options),
    onSome: (rows) =>
      (Arr.isReadonlyArrayNonEmpty(rows) ||
        !options.form.hasAllProjects ||
        !options.projects.isCurrent) &&
      Choice(html, rows, options),
  });
