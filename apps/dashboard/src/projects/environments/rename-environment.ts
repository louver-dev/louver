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
    environment: EnvironmentSchema,
    problem: ChangeProblemSchema,
  },
  Opened: {},
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunRenameEnvironment: { environmentId: EnvironmentIdSchema },
});

const FormElement = Html.ref("RenameEnvironmentForm", "form");

const start = ({ name }: { readonly name: string }) => ({
  form: NameForm.init(name),
  problem: Option.none(),
  waitsFor: Option.none(),
});

const RenameEnvironmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: NameForm.State,
    problem: Schema.Option(ChangeProblemSchema),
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
    FailedRunRenameEnvironment: (state, { environment, problem }) => {
      if (!Option.contains(state.model.waitsFor, environment.id)) {
        return state.emit(
          Events.RefusedRename({ name: environment.name, problem })
        );
      }

      const refused = state.evolve({ problem: Option.some(problem) });

      return problem === "nameTaken"
        ? refused.run(focusInvalid(FormElement))
        : refused;
    },
    Opened: (state) => state.set(start(state.props.environment)),
    RequestedClose: (state) =>
      state.evolve({ waitsFor: Option.none() }).emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const { environment } = state.props;
      const { form, name } = NameForm.send(state.model.form);
      const next = state.evolve({ form: () => form, problem: Option.none() });

      if (Option.isNone(name)) {
        return next;
      }

      const { id: environmentId, projectId } = environment;

      return next.evolve({ waitsFor: Option.some(environmentId) }).run(
        RunRenameEnvironment.make({
          environmentId,
          projectId,
          name: name.value,
        }).pipe(
          answer({
            onProblem: (problem) =>
              Message.FailedRunRenameEnvironment({ environment, problem }),
            onSuccess: () =>
              Message.SucceededRunRenameEnvironment({ environmentId }),
          })
        )
      );
    },
    SucceededRunRenameEnvironment: (state, { environmentId }) =>
      Option.contains(state.model.waitsFor, environmentId)
        ? state.emit(Events.RequestedClose())
        : state.model,
  },
  view: (html, { form, problem }) => {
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
      title: texts.text("environments.renameTitle", { name: environment.name }),
    });
  },
});

/**
 * The form for another name of an environment. The key stays as it is. `RefusedRename` comes when the
 * person closed the form before the server said no.
 */
export const RenameEnvironment = RenameEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunRenameEnvironment))
);
