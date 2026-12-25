import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ManagementRpcs } from "@louver/rpc/management";
import { Dialog } from "@louver/ui/dialog";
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
import { ListEnvironments } from "../queries/list-environments.ts";

class RunRenameEnvironment extends UiRpc.CommandService<RunRenameEnvironment>()(
  "environments/RenameEnvironment",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: ({ projectId }) => [ListEnvironments.entry({ projectId })],
    tag: "environments.rename",
  }
) {}

const Events = UiSchema.TaggedEnum({ Closed: {} });

const Message = UiSchema.TaggedEnum({
  Changed: { name: Schema.String },
  Closed: {},
  Failed: { problem: ChangeProblemSchema },
  Opened: {},
  Submitted: {},
});

const start = ({ name }: { readonly name: string }) => ({
  form: NameForm.init(name),
  problem: Option.none(),
});

const RenameEnvironmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: NameForm.State,
    problem: Schema.Option(ChangeProblemSchema),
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
    Closed: (state) => state.emit(Events.Closed()),
    Failed: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem) }),
    Opened: (state) => state.set(start(state.props.environment)),
    Submitted: (state) => {
      const { form, name } = NameForm.send(state.model.form);
      const next = state.evolve({ form: () => form, problem: Option.none() });

      if (Option.isNone(name)) {
        return next;
      }

      const { id: environmentId, projectId } = state.props.environment;

      return next.run(
        RunRenameEnvironment.make({
          environmentId,
          projectId,
          name: name.value,
        }).pipe(
          answer({
            onProblem: (problem) => Message.Failed({ problem }),
            onSuccess: () => Message.Closed(),
          })
        )
      );
    },
  },
  view: (html, { form, problem }) => {
    const { environment, isOpen } = html.props;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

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
            }),
          ],
          isBusy: html.isRunning(RunRenameEnvironment),
          onSubmit: Message.Submitted(),
          problem: problem.pipe(
            Option.map((why) => whyUnchanged(i18n, why)),
            Option.getOrUndefined
          ),
          submit: texts.text("save"),
        }),
      ],
      onToggle: () => Message.Closed(),
      title: texts.text("environments.renameTitle", { name: environment.name }),
    });
  },
});

/** The form for another name of an environment. The key stays as it is. */
export const RenameEnvironment = RenameEnvironmentNoDeps.pipe(
  Component.provide(changeLayer(RunRenameEnvironment, reloadSettings))
);
