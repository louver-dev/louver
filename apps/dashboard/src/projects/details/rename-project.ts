import { ProjectSchema } from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { ManagementRpcs } from "@louver/rpc/management";
import { Form } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FormEnd } from "#dashboard/components/form/form-end.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";
import {
  ChangeProblemSchema,
  changeProblem,
  staleSettings,
} from "#dashboard/projects/changes/change-problem.ts";
import { NameField } from "#dashboard/projects/changes/name-field.ts";
import { whyUnchanged } from "#dashboard/projects/changes/why-unchanged.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

class RunRenameProject extends UiRpc.CommandService<RunRenameProject>()(
  "projects/RunRenameProject",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    tag: "projects.rename",
  }
) {}

const Outcome = UiSchema.TaggedEnum({
  Failed: { problem: ChangeProblemSchema },
  Saved: { name: NameSchema },
});

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  ChangedSavedName: { name: Schema.String },
  CompletedRunRenameProject: { outcome: Outcome },
  SubmittedForm: {},
});

const RenameProjectNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    form: NameForm.State,
    outcome: Schema.Option(Outcome),
  }),
  name: "RenameProject",
  props: Schema.Struct({
    labelledBy: Schema.String,
    project: ProjectSchema,
  }),
  reads: { i18n: Texts },
  restore: (model) => UiStruct.evolve(model, { outcome: Option.none() }),
}).make({
  init: ({ props }) => ({
    form: NameForm.init(props.project.name),
    outcome: Option.none(),
  }),
  onPropsChange: ({ project: { name } }, { project: { name: previous } }) =>
    name === previous ? undefined : Message.ChangedSavedName({ name }),
  update: {
    ChangedName: (state, { name }) =>
      state.evolve({
        form: NameForm.change(name),
        outcome: Option.none(),
      }),
    ChangedSavedName: (state, { name }) =>
      state.evolve({ form: NameForm.follow(name) }),
    CompletedRunRenameProject: (state, { outcome }) =>
      state.evolve({ outcome: Option.some(outcome) }),
    SubmittedForm: (state) => {
      const { form, name: sent } = NameForm.send(state.model.form);
      const next = state.evolve({ form: () => form, outcome: Option.none() });
      const { id: projectId } = state.props.project;

      return Option.match(sent, {
        onNone: () => next,
        onSome: (name) =>
          next.run(
            RunRenameProject.make({ name, projectId }).pipe(
              Command.match({
                onFailure: (error) =>
                  Message.CompletedRunRenameProject({
                    outcome: Outcome.Failed({ problem: changeProblem(error) }),
                  }),
                onSuccess: () =>
                  Message.CompletedRunRenameProject({
                    outcome: Outcome.Saved({ name }),
                  }),
              })
            )
          ),
      });
    },
  },
  view: (html, { form, outcome }) => {
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const now = Option.getOrUndefined(outcome);

    return Form(html, {
      children: [
        NameField(html, {
          form,
          i18n,
          isLabelHidden: true,
          onChange: (name) => Message.ChangedName({ name }),
        }),
        FormEnd(html, {
          i18n,
          error:
            now !== undefined && Outcome.guards.Failed(now)
              ? whyUnchanged(i18n, now.problem)
              : undefined,
          isBusy: html.isRunning(RunRenameProject),
          submit: texts.text("save"),
          success:
            now !== undefined &&
            Outcome.guards.Saved(now) &&
            Option.contains(NameForm.value(form), now.name)
              ? texts.text("project.nameSaved")
              : undefined,
          variant: "primary",
        }),
      ],
      element: html.form
        .attrs({ "aria-labelledby": html.props.labelledBy, novalidate: "" })
        .class("grid gap-4"),
      onSubmit: Message.SubmittedForm(),
    });
  },
});

/**
 * The form for another name of a project. The navigation shows the new name as soon as it is saved.
 * `labelledBy` is the id of the title that names the form.
 */
export const RenameProject = RenameProjectNoDeps.pipe(
  Component.provide(changeLayer(RunRenameProject))
);
