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

import { LouverClient } from "../../api/services/louver-client.ts";
import { DialogForm, whenOpened } from "../../components/form/dialog-form.ts";
import { NameForm } from "../../components/form/name-form.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  answer,
  reloadSettings,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { NameField } from "../changes/name-field.ts";

class RunRenameEnvironment extends UiRpc.CommandService<RunRenameEnvironment>()(
  "environments/RunRenameEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    runGroup: ["environmentId"],
    tag: "environments.rename",
  }
) {}

const Events = UiSchema.TaggedEnum({
  Closed: {},
  Refused: { name: Schema.String, problem: ChangeProblemSchema },
});

const Message = UiSchema.TaggedEnum({
  Changed: { name: Schema.String },
  Closed: {},
  Failed: { environment: EnvironmentSchema, problem: ChangeProblemSchema },
  Opened: {},
  Renamed: { environmentId: EnvironmentIdSchema },
  Submitted: {},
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
    Changed: (state, { name }) =>
      state.evolve({
        form: NameForm.change(name),
        problem: Option.none(),
      }),
    Closed: (state) =>
      state.evolve({ waitsFor: Option.none() }).emit(Events.Closed()),
    Failed: (state, { environment, problem }) => {
      if (!Option.contains(state.model.waitsFor, environment.id)) {
        return state.emit(Events.Refused({ name: environment.name, problem }));
      }

      const refused = state.evolve({ problem: Option.some(problem) });

      return problem === "nameTaken"
        ? refused.run(focusInvalid(FormElement))
        : refused;
    },
    Opened: (state) => state.set(start(state.props.environment)),
    Renamed: (state, { environmentId }) =>
      Option.contains(state.model.waitsFor, environmentId)
        ? state.emit(Events.Closed())
        : state.model,
    Submitted: (state) => {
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
            onProblem: (problem) => Message.Failed({ environment, problem }),
            onSuccess: () => Message.Renamed({ environmentId }),
          })
        )
      );
    },
  },
  view: (html, { form, problem }) => {
    const { environment, isOpen } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const isTaken = Option.contains(problem, "nameTaken");

    const why = problem.pipe(
      Option.map((reason) => whyUnchanged(i18n, reason)),
      Option.getOrUndefined
    );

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
              onChange: (name) => Message.Changed({ name }),
              refused: isTaken ? why : undefined,
            }),
          ],
          formRef: FormElement,
          isBusy: html.isRunning(RunRenameEnvironment, {
            environmentId: environment.id,
          }),
          onSubmit: Message.Submitted(),
          problem: isTaken ? undefined : why,
          submit: texts.text("save"),
        }),
      ],
      onToggle: () => Message.Closed(),
      title: texts.text("environments.renameTitle", { name: environment.name }),
    });
  },
});

/**
 * The form for another name of an environment. The key stays as it is. `Refused` comes when the
 * person closed the form before the server said no.
 */
export const RenameEnvironment = RenameEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunRenameEnvironment, reloadSettings))
);
