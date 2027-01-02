import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ManagementRpcs } from "@louver/rpc/management";
import { Dialog } from "@louver/ui/dialog";
import { focusInvalid } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import {
  DialogForm,
  whenOpened,
} from "#dashboard/components/form/dialog-form.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";
import {
  ChangeProblemSchema,
  answer,
  staleSettings,
} from "#dashboard/projects/changes/change-problem.ts";
import { NameField } from "#dashboard/projects/changes/name-field.ts";
import { whyUnchangedIfAny } from "#dashboard/projects/changes/why-unchanged.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

class RunRenameEnvironment extends UiRpc.CommandService<RunRenameEnvironment>()(
  "environments/RunRenameEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["environmentId"],
    tag: "environments.rename",
  }
) {}

const Events = UiSchema.TaggedEnum({
  RefusedRename: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  FailedRunRenameEnvironment: {
    environmentId: EnvironmentIdSchema,
    name: Schema.String,
    problem: ChangeProblemSchema,
    savedName: Schema.String,
  },
  Opened: {},
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunRenameEnvironment: {
    environmentId: EnvironmentIdSchema,
    name: Schema.String,
  },
});

const FormElement = Html.ref("RenameEnvironmentForm", "form");

const start = ({ name }: { readonly name: string }) => ({
  form: NameForm.init(name),
  problem: Option.none(),
  savedName: name,
  waitsFor: Option.none(),
});

const holds = (form: typeof NameForm.State.Type, name: string) =>
  Option.contains(NameForm.value(form), name);

const RenameEnvironmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: NameForm.State,
    problem: Schema.Option(ChangeProblemSchema),
    savedName: Schema.String,
    waitsFor: Schema.Option(EnvironmentIdSchema),
  }),
  name: "RenameEnvironment",
  props: Schema.Struct({
    environment: EnvironmentSchema,
    isOpen: Schema.Boolean,
  }),
  reads: { i18n: Texts },
}).make({
  init: ({ props }) => start(props.environment),
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    ChangedName: (state, { name }) =>
      state.evolve({
        form: NameForm.change(name),
        problem: Option.none(),
      }),
    FailedRunRenameEnvironment: (
      state,
      { environmentId, name, problem, savedName }
    ) => {
      if (!Option.contains(state.model.waitsFor, environmentId)) {
        return state.emit(Events.RefusedRename({ name: savedName, problem }));
      }

      const refused = state.evolve({ problem: Option.some(problem) });

      if (problem !== "nameTaken") {
        return refused;
      }

      return holds(state.model.form, name)
        ? refused.run(focusInvalid(FormElement))
        : state.model;
    },
    Opened: (state) => state.set(start(state.props.environment)),
    RequestedClose: (state) =>
      state.evolve({ waitsFor: Option.none() }).emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const { id: environmentId, projectId } = state.props.environment;
      const { savedName } = state.model;
      const { form, name: sent } = NameForm.send(state.model.form);
      const next = state.evolve({ form: () => form, problem: Option.none() });

      if (Option.isNone(sent)) {
        return next;
      }

      const { value: name } = sent;

      return next.evolve({ waitsFor: Option.some(environmentId) }).run(
        RunRenameEnvironment.make({ environmentId, name, projectId }).pipe(
          answer({
            onProblem: (problem) =>
              Message.FailedRunRenameEnvironment({
                environmentId,
                name,
                problem,
                savedName,
              }),
            onSuccess: () =>
              Message.SucceededRunRenameEnvironment({ environmentId, name }),
          })
        )
      );
    },
    SucceededRunRenameEnvironment: (state, { environmentId, name }) => {
      if (!Option.contains(state.model.waitsFor, environmentId)) {
        return state.model;
      }

      return holds(state.model.form, name)
        ? state.emit(Events.RequestedClose())
        : state.evolve({ savedName: name });
    },
  },
  view: (html, { form, problem, savedName }) => {
    const { environment, isOpen } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const isTaken = Option.contains(problem, "nameTaken");

    const why = whyUnchangedIfAny(i18n, problem);

    return Dialog(html, {
      isOpen,
      children: (close) => [
        DialogForm(html, {
          close,
          i18n,
          children: [
            NameField(html, {
              form,
              i18n,
              onChange: (name) => Message.ChangedName({ name }),
              refused: isTaken ? why : undefined,
            }),
          ],
          formRef: FormElement,
          isBusy: html.isRunning(RunRenameEnvironment, {
            environmentId: environment.id,
          }),
          onSubmit: Message.SubmittedForm(),
          problem: isTaken ? undefined : why,
          submit: texts.text("save"),
        }),
      ],
      onToggle: () => Message.RequestedClose(),
      title: texts.text("environments.renameTitle", { name: savedName }),
    });
  },
});

/**
 * The form for another name of an environment. The key stays as it is. It stays open if the person
 * changed the name again during the save. `RefusedRename` comes when the person closed the form before
 * the server said no.
 */
export const RenameEnvironment = RenameEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunRenameEnvironment))
);
