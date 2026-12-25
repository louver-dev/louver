import { ProjectIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ManagementRpcs } from "@louver/rpc/management";
import { Dialog } from "@louver/ui/dialog";
import { focusInvalid } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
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
  changeProblem,
  reloadSettings,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { ListEnvironments } from "../queries/list-environments.ts";
import { EnvironmentFields, NameAndKeyForm } from "./key-form.ts";

class RunCreateEnvironment extends UiRpc.CommandService<RunCreateEnvironment>()(
  "environments/CreateEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: ({ projectId }) => [ListEnvironments.entry({ projectId })],
    tag: "environments.create",
  }
) {}

const Events = UiSchema.TaggedEnum({
  Closed: {},
  Created: { environment: EnvironmentSchema },
});

const Message = UiSchema.TaggedEnum({
  Changed: { field: NameAndKeyForm.Field, text: Schema.String },
  Closed: {},
  Created: { environment: EnvironmentSchema },
  Failed: { problem: ChangeProblemSchema },
  FoundKeyTaken: {},
  Opened: {},
  Submitted: {},
});

const FormElement = Html.ref("CreateEnvironmentForm", "form");

const start = () => ({
  form: NameAndKeyForm.empty(),
  problem: Option.none(),
  stage: "editing" as const,
});

const CreateEnvironmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: NameAndKeyForm.State,
    problem: Schema.Option(ChangeProblemSchema),
    stage: Schema.Literals(["created", "editing", "saving"]),
  }),
  name: "CreateEnvironment",
  props: Schema.Struct({ isOpen: Schema.Boolean, projectId: ProjectIdSchema }),
  reads: { i18n: Texts },
}).make({
  init: start,
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    Changed: (state, { field, text }) =>
      state.model.stage === "editing"
        ? state.evolve({
            form: (form) => NameAndKeyForm.change(form, field, text),
          })
        : state.model,
    Closed: (state) => state.emit(Events.Closed()),
    Created: (state, { environment }) =>
      state.evolve({ stage: "created" }).emit(Events.Created({ environment })),
    Failed: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem), stage: "editing" }),
    FoundKeyTaken: (state) =>
      state
        .evolve({ form: NameAndKeyForm.refuseKey, stage: "editing" })
        .run(focusInvalid(FormElement)),
    Opened: (state) =>
      state.model.stage === "created"
        ? state.set(start())
        : state.evolve({ problem: Option.none() }),
    Submitted: (state) => {
      if (state.model.stage !== "editing") {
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
          checked.evolve({ stage: "saving" }).run(
            RunCreateEnvironment.make({
              ...details,
              projectId: state.props.projectId,
            }).pipe(
              Command.match({
                onFailure: (error) =>
                  Predicate.isTagged(error, "KeyTaken")
                    ? Message.FoundKeyTaken()
                    : Message.Failed({ problem: changeProblem(error) }),
                onSuccess: (environment) => Message.Created({ environment }),
              })
            )
          ),
      });
    },
  },
  view: (html, { form, problem, stage }) => {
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
          isBusy: stage === "saving",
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

/** The form for a new environment. It keeps what the person typed until the environment is there. */
export const CreateEnvironment = CreateEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunCreateEnvironment, reloadSettings))
);
