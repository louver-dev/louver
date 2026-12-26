import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import { SdkSecretSchema } from "@louver/contracts/sdk/secret";
import { Dialog } from "@louver/ui/dialog";
import { RadioList } from "@louver/ui/radio-list";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ShownOnce } from "../../components/copy/shown-once.ts";
import { DialogForm, whenOpened } from "../../components/form/dialog-form.ts";
import { NameForm } from "../../components/form/name-form.ts";
import { SecretSchema } from "../../domain/session/secret.ts";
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
import { KeyUse } from "./key-use.ts";
import { RunCreateSdkKey } from "./run-create-sdk-key.ts";

const KindSchema = SdkKeySchema.fields.kind;

const Events = UiSchema.TaggedEnum({ Closed: {}, Created: {}, Finished: {} });

const Message = UiSchema.TaggedEnum({
  Changed: { name: Schema.String },
  Closed: {},
  Created: { kind: KindSchema, secret: SdkSecretSchema },
  Failed: { problem: ChangeProblemSchema },
  Opened: {},
  Picked: { kind: KindSchema },
  Submitted: {},
});

const start = () => ({
  createdKind: Option.none(),
  form: NameForm.init(""),
  kind: "server" as const,
  problem: Option.none(),
  secret: Option.none(),
});

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    createdKind: Schema.Option(KindSchema),
    form: NameForm.State,
    kind: KindSchema,
    problem: Schema.Option(ChangeProblemSchema),
    secret: Schema.Option(SecretSchema),
  }),
  name: "CreateSdkKey",
  props: Schema.Struct({
    environment: EnvironmentSchema,
    isOpen: Schema.Boolean,
  }),
  reads: { i18n: Texts },
  restore: false,
});

const CreateSdkKeyNoDeps = Definition.make({
  init: start,
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    Changed: (state, { name }) => state.evolve({ form: NameForm.change(name) }),
    Closed: (state) =>
      state
        .evolve({ secret: Option.none() })
        .emit(
          Option.isSome(state.model.createdKind)
            ? Events.Finished()
            : Events.Closed()
        ),
    Created: (state, { kind, secret }) =>
      state
        .evolve({
          createdKind: Option.some(kind),
          secret: Option.some(secret),
        })
        .emit(Events.Created()),
    Failed: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem) }),
    Opened: (state) =>
      Option.isSome(state.model.createdKind) &&
      Option.isNone(state.model.secret)
        ? state.set(start())
        : state.evolve({ problem: Option.none() }),
    Picked: (state, { kind }) => state.evolve({ kind }),
    Submitted: (state) => {
      const { id: environmentId, projectId } = state.props.environment;
      const { kind } = state.model;
      const { form, name: sent } = NameForm.send(state.model.form);
      const next = state.evolve({ form: () => form, problem: Option.none() });

      return Option.match(sent, {
        onNone: () => next,
        onSome: (name) =>
          next.run(
            RunCreateSdkKey.make({ environmentId, kind, name, projectId }).pipe(
              answer({
                onProblem: (problem) => Message.Failed({ problem }),
                onSuccess: ({ key, secret }) =>
                  Message.Created({ kind: key.kind, secret }),
              })
            )
          ),
      });
    },
  },
  view: (html, { createdKind, form, kind, problem, secret }) => {
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const fields = () => [
      NameField(html, {
        form,
        i18n,
        hint: texts.text("sdkKeys.nameHint"),
        onChange: (name) => Message.Changed({ name }),
      }),
      RadioList(html, {
        items: Arr.map(KindSchema.literals, (value) => ({
          hint: texts.text(`sdkKeys.${value}Hint`),
          label: texts.text(`sdkKeys.kinds.${value}`),
          value,
        })),
        label: texts.text("sdkKeys.kind"),
        name: "sdk-key-kind",
        onPick: (picked) => Message.Picked({ kind: picked }),
        value: kind,
      }),
    ];

    const isCreated = Option.isSome(createdKind);

    return Dialog(html, {
      children: (close) => [
        !isCreated &&
          DialogForm(html, {
            close,
            i18n,
            children: fields(),
            isBusy: html.isRunning(RunCreateSdkKey),
            onSubmit: Message.Submitted(),
            problem: problem.pipe(
              Option.map((why) => whyUnchanged(i18n, why)),
              Option.getOrUndefined
            ),
            submit: texts.text("sdkKeys.submit"),
          }),
        Option.match(createdKind, {
          onNone: () => false,
          onSome: (created) =>
            ShownOnce(html, {
              close,
              i18n,
              secret,
              hint: texts.text("sdkKeys.onlyNow"),
              id: "new-sdk-key",
              label: texts.text("sdkKeys.key"),
              usage: [KeyUse(html, { i18n, kind: created })],
            }),
        }),
      ],
      isLocked: isCreated,
      isOpen: html.props.isOpen,
      onToggle: () => Message.Closed(),
      title: texts.text(isCreated ? "sdkKeys.copyTitle" : "sdkKeys.create"),
    });
  },
});

/**
 * The form for a new SDK key of an environment. After that it shows the key once, and forgets it
 * when it closes, which sends `Finished`. Open it on `Created`, because the person can close it while the server works.
 */
export const CreateSdkKey = CreateSdkKeyNoDeps.pipe(
  Component.provide(changeLayer(RunCreateSdkKey, reloadSettings))
);
