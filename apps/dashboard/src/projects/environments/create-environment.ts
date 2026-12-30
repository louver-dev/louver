import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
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
import {
  ChangeProblemSchema,
  answer,
  staleSettings,
} from "#dashboard/projects/changes/change-problem.ts";
import { whyUnchangedIfAny } from "#dashboard/projects/changes/why-unchanged.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { EnvironmentFields, NameAndKeyForm } from "./key-form.ts";

class RunCreateEnvironment extends UiRpc.CommandService<RunCreateEnvironment>()(
  "environments/RunCreateEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["key"],
    tag: "environments.create",
  }
) {}

const Events = UiSchema.TaggedEnum({
  CreatedEnvironment: {
    environment: EnvironmentSchema,
    isAsking: Schema.Boolean,
  },
  RefusedEnvironment: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  ChangedField: { field: NameAndKeyForm.Field, text: Schema.String },
  FailedRunCreateEnvironment: {
    key: EntityKeySchema,
    name: Schema.String,
    problem: ChangeProblemSchema,
  },
  Opened: {},
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunCreateEnvironment: { environment: EnvironmentSchema },
});

const FormElement = Html.ref("CreateEnvironmentForm", "form");

const start = () => ({
  form: NameAndKeyForm.empty(),
  isCreated: false,
  problem: Option.none(),
});

const isAbout = (form: typeof NameAndKeyForm.State.Type, key: EntityKey) =>
  Option.exists(NameAndKeyForm.value(form), (sent) => sent.key === key);

const CreateEnvironmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: NameAndKeyForm.State,
    isCreated: Schema.Boolean,
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "CreateEnvironment",
  props: Schema.Struct({ isOpen: Schema.Boolean, projectId: ProjectIdSchema }),
  reads: { i18n: Texts },
}).make({
  init: start,
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    ChangedField: (state, { field, text }) =>
      state.evolve({
        form: (form) => NameAndKeyForm.change(form, field, text),
      }),
    FailedRunCreateEnvironment: (state, { key, name, problem }) => {
      if (!state.props.isOpen || !isAbout(state.model.form, key)) {
        return state.emit(Events.RefusedEnvironment({ name, problem }));
      }

      return problem === "keyTaken" || problem === "nameTaken"
        ? state
            .evolve({
              form: NameAndKeyForm.refuse(
                problem === "keyTaken" ? "key" : "name"
              ),
            })
            .run(focusInvalid(FormElement))
        : state.evolve({ problem: Option.some(problem) });
    },
    Opened: (state) => state.set(start()),
    RequestedClose: (state) => state.emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      if (state.model.isCreated) {
        return state.model;
      }

      const form = NameAndKeyForm.submit(state.model.form);

      const checked = state.evolve({
        form: () => form,
        problem: Option.none(),
      });

      return Option.match(NameAndKeyForm.value(form), {
        onNone: () => checked,
        onSome: (details) =>
          checked.run(
            RunCreateEnvironment.make({
              ...details,
              projectId: state.props.projectId,
            }).pipe(
              answer({
                onProblem: (problem) =>
                  Message.FailedRunCreateEnvironment({ ...details, problem }),
                onSuccess: (environment) =>
                  Message.SucceededRunCreateEnvironment({ environment }),
              })
            )
          ),
      });
    },
    SucceededRunCreateEnvironment: (state, { environment }) => {
      const isSent = isAbout(state.model.form, environment.key);
      const isAsking = state.props.isOpen && isSent;

      return state
        .evolve({ isCreated: (isCreated) => isCreated || isSent })
        .emit(Events.CreatedEnvironment({ environment, isAsking }));
    },
  },
  view: (html, { form, problem }) => {
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    return Dialog(html, {
      children: (close) => [
        DialogForm(html, {
          close,
          i18n,
          children: EnvironmentFields(html, {
            form,
            i18n,
            onChange: (field, text) => Message.ChangedField({ field, text }),
          }),
          formRef: FormElement,
          isBusy: Option.exists(NameAndKeyForm.value(form), ({ key }) =>
            html.isRunning(RunCreateEnvironment, { key })
          ),
          onSubmit: Message.SubmittedForm(),
          problem: whyUnchangedIfAny(i18n, problem),
          submit: texts.text("environments.submit"),
        }),
      ],
      description: texts.text("environments.createLead"),
      isOpen: html.props.isOpen,
      onToggle: () => Message.RequestedClose(),
      title: texts.text("environments.create"),
    });
  },
});

/**
 * The form for a new environment, empty each time it opens. The person can close it while the server
 * works, and write the next one. So only with `isAsking` the form is still about the environment of
 * `CreatedEnvironment`, and `RefusedEnvironment` comes instead of a problem in the form.
 */
export const CreateEnvironment = CreateEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunCreateEnvironment))
);
