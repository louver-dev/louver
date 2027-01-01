import { ProjectIdSchema } from "@louver/contracts/id";
import { Check, CheckList } from "@louver/ui/choices";
import { ErrorText } from "@louver/ui/error-text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";

import { distinctNames } from "#dashboard/assistants/distinct-names.ts";
import { RetryButton } from "#dashboard/components/page-state/retry-button.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { hasAllProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type {
  ChosenState,
  KnownProjects,
  LimitsAnswers,
} from "./chosen-state.ts";
import { LimitsChange, LimitsForm } from "./limits-form.ts";
import type { LimitsFormState } from "./limits-form.ts";
import { ProjectChoice } from "./project-choice.ts";

export interface LimitsOptions<M> {
  readonly answers: LimitsAnswers;
  readonly form: LimitsFormState;
  readonly i18n: Translator;
  /** What `chosenState` says about the `form` and the `answers`. */
  readonly known: ChosenState;
  readonly onChange: (change: typeof LimitsChange.Type) => M;
  /** The message for `Try again`, when a newer answer about the projects got lost. */
  readonly onRetry: M;
}

const labelled = (projects: KnownProjects["rows"]) =>
  distinctNames(projects, ({ key }) => `(${key})`);

const FailedNote = <M>(
  html: Html.H<M>,
  { i18n, known, onRetry }: LimitsOptions<M>
) =>
  html.div.class("mt-2 flex flex-wrap items-center gap-3").children(
    html.p
      .attr("role", "alert")
      .class("text-pretty")
      .children(limitsTexts(i18n).text("projectsFailed")),
    RetryButton(html, {
      onEmit: { Retried: () => onRetry },
      props: { isBusy: known.isWaiting },
    })
  );

const Missing = <M>(html: Html.H<M>, options: LimitsOptions<M>) =>
  html.div.children(
    html.p
      .class("font-semibold")
      .children(limitsTexts(options.i18n).text("projects")),
    FailedNote(html, options)
  );

const ShortList = <M>(
  html: Html.H<M>,
  { rows }: KnownProjects,
  { form, onChange }: LimitsOptions<M>
) =>
  html.div.class("rounded-md border border-field p-1").children(
    CheckList(html, {
      items: Arr.map(labelled(rows), ({ item, label }) => ({
        label,
        isPicked: Arr.contains(form.chosen, item.id),
        value: item.id,
      })),
      onPick: (id) =>
        onChange(LimitsChange.ToggledProject({ id: ProjectIdSchema.make(id) })),
    })
  );

const LongList = <M>(
  html: Html.H<M>,
  { answers, form, i18n, known, onChange, onRetry }: LimitsOptions<M>
) =>
  html.div.children(
    ProjectChoice(html, {
      key: "choice",
      onEmit: {
        Toggled: ({ id }) => onChange(LimitsChange.ToggledProject({ id })),
      },
      props: { chosen: form.chosen, isFailed: known.hasFailed },
    }),
    html.p
      .attr("role", "status")
      .class("mt-2 text-sm text-soft")
      .children(
        limitsTexts(i18n).text("chosen", { count: form.chosen.length })
      ),
    RetriedSearch(html, {
      onRetry,
      results: [
        answers.projects,
        ...Arr.map(answers.newest, ({ result }) => result),
      ],
    })
  );

const Chosen = <M>(
  html: Html.H<M>,
  projects: KnownProjects,
  options: LimitsOptions<M>
) => {
  const isShown =
    Arr.isReadonlyArrayNonEmpty(projects.rows) && !options.form.hasAllProjects;

  return (
    isShown &&
    html.div
      .class("mt-2.5")
      .children(
        hasAllProjects(projects)
          ? ShortList(html, projects, options)
          : LongList(html, options)
      )
  );
};

const problemIn = <M>({ form, known }: LimitsOptions<M>) => {
  if (known.isCurrent) {
    return form.isSubmitted && !known.isEnough ? "noProject" : undefined;
  }

  return LimitsForm.isEarly(form, known) && !known.isBlocked
    ? "tooEarly"
    : undefined;
};

const Choice = <M>(
  html: Html.H<M>,
  projects: KnownProjects,
  options: LimitsOptions<M>
) => {
  const { form, i18n, known, onChange } = options;
  const texts = limitsTexts(i18n);
  const { hasFailed, hidden } = known;
  const problem = problemIn(options);

  return html.fieldset
    .attr(
      "aria-describedby",
      problem === undefined ? undefined : "limits-problem"
    )
    .class("min-w-0")
    .children(
      html.legend.class("mb-2 font-semibold").children(texts.text("projects")),
      Check(html, {
        hint: texts.text("allProjectsHint"),
        isPicked: form.hasAllProjects,
        label: texts.text("allProjects"),
        onPick: onChange(LimitsChange.ToggledAllProjects()),
      }),
      Chosen(html, projects, options),
      hidden > 0 &&
        html.p
          .class("mt-2 text-pretty text-soft")
          .children(texts.text("hiddenProjects", { count: hidden })),
      hasFailed && FailedNote(html, options),
      ErrorText(html)
        .id("limits-problem")
        .class("mt-2")
        .children(problem !== undefined && texts.text(problem))
    );
};

/** Asks which projects an assistant or a token can use. More than a few are a list with a search. If they did not load, or can be too old, it says so. A user without projects has nothing to choose, and sees nothing of it. */
export const ProjectsField = <M>(
  html: Html.H<M>,
  options: LimitsOptions<M>
) => {
  const { answers, form } = options;
  const { projects } = answers;
  const hasFailed = AsyncResult.isFailure(projects);

  return projects.pipe(
    AsyncResult.value,
    Option.match({
      onNone: () => hasFailed && Missing(html, options),
      onSome: (first) =>
        (hasFailed ||
          Arr.isReadonlyArrayNonEmpty(first.rows) ||
          !form.hasAllProjects) &&
        Choice(html, first, options),
    })
  );
};
