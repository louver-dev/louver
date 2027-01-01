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

import { ShownOnce } from "#dashboard/components/copy/shown-once.ts";
import {
  DialogForm,
  whenOpened,
} from "#dashboard/components/form/dialog-form.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";
import { SecretSchema } from "#dashboard/domain/session/secret.ts";
import {
  ChangeProblemSchema,
  answer,
} from "#dashboard/projects/changes/change-problem.ts";
import { NameField } from "#dashboard/projects/changes/name-field.ts";
import { whyUnchangedIfAny } from "#dashboard/projects/changes/why-unchanged.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { KeyUse } from "./key-use.ts";
import { RunCreateSdkKey } from "./run-create-sdk-key.ts";

const KindSchema = SdkKeySchema.fields.kind;

const Events = UiSchema.TaggedEnum({
  CreatedSdkKey: { sdkKey: SdkKeySchema },
  FinishedCreation: {},
  RefusedSdkKey: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  FailedRunCreateSdkKey: { name: Schema.String, problem: ChangeProblemSchema },
  Opened: {},
  PickedKind: { kind: KindSchema },
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunCreateSdkKey: { sdkKey: SdkKeySchema, secret: SdkSecretSchema },
});

const start = () => ({
  createdKind: Option.none(),
  form: NameForm.init(""),
  kind: "server" as const,
  problem: Option.none(),
  secret: Option.none(),
});

const isAbout = (form: typeof NameForm.State.Type, name: string) =>
  Option.contains(NameForm.value(form), name);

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
    ChangedName: (state, { name }) =>
      state.evolve({ form: NameForm.change(name) }),
    FailedRunCreateSdkKey: (state, { name, problem }) =>
      state.props.isOpen && isAbout(state.model.form, name)
        ? state.evolve({ problem: Option.some(problem) })
        : state.emit(Events.RefusedSdkKey({ name, problem })),
    Opened: (state) =>
      state.evolve({
        createdKind: Option.filter(() => Option.isSome(state.model.secret)),
        problem: Option.none(),
      }),
    PickedKind: (state, { kind }) => state.evolve({ kind }),
    RequestedClose: (state) =>
      Option.isSome(state.model.createdKind)
        ? state
            .evolve({ secret: Option.none() })
            .emit(Events.FinishedCreation())
        : state.set(start()).emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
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
                onProblem: (problem) =>
                  Message.FailedRunCreateSdkKey({ name, problem }),
                onSuccess: ({ key, secret }) =>
                  Message.SucceededRunCreateSdkKey({ sdkKey: key, secret }),
              })
            )
          ),
      });
    },
    SucceededRunCreateSdkKey: (state, { sdkKey, secret }) =>
      state
        .set({
          ...(isAbout(state.model.form, sdkKey.name) ? start() : state.model),
          createdKind: Option.some(sdkKey.kind),
          secret: Option.some(secret),
        })
        .emit(Events.CreatedSdkKey({ sdkKey })),
  },
  view: (html, { createdKind, form, kind, problem, secret }) => {
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const fields = () => [
      NameField(html, {
        form,
        i18n,
        hint: texts.text("sdkKeys.nameHint"),
        onChange: (name) => Message.ChangedName({ name }),
      }),
      RadioList(html, {
        items: Arr.map(KindSchema.literals, (value) => ({
          hint: texts.text(`sdkKeys.${value}Hint`),
          label: texts.text(`sdkKeys.kinds.${value}`),
          value,
        })),
        label: texts.text("sdkKeys.kind"),
        name: "sdk-key-kind",
        onPick: (picked) => Message.PickedKind({ kind: picked }),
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
            onSubmit: Message.SubmittedForm(),
            problem: whyUnchangedIfAny(i18n, problem),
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
      onToggle: () => Message.RequestedClose(),
      title: texts.text(isCreated ? "sdkKeys.copyTitle" : "sdkKeys.create"),
    });
  },
});

/**
 * The form for a new SDK key of an environment. After that it shows the key once, and forgets it
 * when it closes, which sends `FinishedCreation`. The person can close the form while the server works, and
 * write the next one. So open it on `CreatedSdkKey`, and `RefusedSdkKey` comes instead of a problem in the form.
 */
export const CreateSdkKey = CreateSdkKeyNoDeps.pipe(
  Component.provide(RunCreateSdkKey.live)
);
