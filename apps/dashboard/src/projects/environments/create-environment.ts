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

import { LouverClient } from "../../api/services/louver-client.ts";
import { DialogForm, whenOpened } from "../../components/form/dialog-form.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  answer,
  reloadSettings,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { EnvironmentFields, NameAndKeyForm } from "./key-form.ts";

class RunCreateEnvironment extends UiRpc.CommandService<RunCreateEnvironment>()(
  "environments/CreateEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    runGroup: ["key"],
    tag: "environments.create",
  }
) {}

const Events = UiSchema.TaggedEnum({
  Closed: {},
  Created: { environment: EnvironmentSchema, isAsking: Schema.Boolean },
  Refused: { name: Schema.String, problem: ChangeProblemSchema },
});

const Message = UiSchema.TaggedEnum({
  Changed: { field: NameAndKeyForm.Field, text: Schema.String },
  Closed: {},
  Created: { environment: EnvironmentSchema },
  Failed: {
    key: EntityKeySchema,
    name: Schema.String,
    problem: ChangeProblemSchema,
  },
  Opened: {},
  Submitted: {},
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
    Changed: (state, { field, text }) =>
      state.evolve({
        form: (form) => NameAndKeyForm.change(form, field, text),
      }),
    Closed: (state) => state.emit(Events.Closed()),
    Created: (state, { environment }) => {
      const isSent = isAbout(state.model.form, environment.key);
      const isAsking = state.props.isOpen && isSent;

      return state
        .evolve({ isCreated: (isCreated) => isCreated || isSent })
        .emit(Events.Created({ environment, isAsking }));
    },
    Failed: (state, { key, name, problem }) => {
      if (!state.props.isOpen || !isAbout(state.model.form, key)) {
        return state.emit(Events.Refused({ name, problem }));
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
    Opened: (state) =>
      state.model.isCreated
        ? state.set(start())
        : state.evolve({ problem: Option.none() }),
    Submitted: (state) => {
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
                onProblem: (problem) => Message.Failed({ ...details, problem }),
                onSuccess: (environment) => Message.Created({ environment }),
              })
            )
          ),
      });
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
            onChange: (field, text) => Message.Changed({ field, text }),
          }),
          formRef: FormElement,
          isBusy: Option.exists(NameAndKeyForm.value(form), ({ key }) =>
            html.isRunning(RunCreateEnvironment, { key })
          ),
          onSubmit: Message.Submitted(),
          problem: problem.pipe(
            Option.map((why) => whyUnchanged(i18n, why)),
            Option.getOrUndefined
          ),
          submit: texts.text("environments.submit"),
        }),
      ],
      description: texts.text("environments.createLead"),
      isOpen: html.props.isOpen,
      onToggle: () => Message.Closed(),
      title: texts.text("environments.create"),
    });
  },
});

/**
 * The form for a new environment. It keeps what the person typed until the environment is there. The
 * person can close it while the server works, and write the next one. So only with `isAsking` the
 * form is still about the environment of `Created`, and `Refused` comes instead of a problem in the form.
 */
export const CreateEnvironment = CreateEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunCreateEnvironment, reloadSettings))
);
