import { ProjectIdSchema } from "@louver/contracts/id";
import {
  AttributeDescriptionSchema,
  AttributeRefSchema,
} from "@louver/contracts/sdk/contexts";
import { ManagementRpcs } from "@louver/rpc/management";
import { Dialog } from "@louver/ui/dialog";
import { TextAreaField, TextField } from "@louver/ui/field";
import { RadioList } from "@louver/ui/radio-list";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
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

import { AttributeForm } from "./attribute-form.ts";

class RunEnterAttribute extends UiRpc.CommandService<RunEnterAttribute>()(
  "projects/RunEnterAttribute",
  {
    client: LouverClient,
    group: ManagementRpcs,
    invalidates: staleSettings,
    runGroup: ["attribute", "kind"],
    tag: "attributes.enter",
  }
) {}

const Events = UiSchema.TaggedEnum({
  EnteredAttribute: { isAsking: Schema.Boolean, name: Schema.String },
  RefusedAttribute: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedClose: {},
});

const SentSchema = Schema.Struct({
  ...AttributeRefSchema.fields,
  description: AttributeDescriptionSchema,
  opening: Schema.Natural,
});

const Message = UiSchema.TaggedEnum({
  ChangedField: { field: AttributeForm.Field, text: Schema.String },
  FailedRunEnterAttribute: {
    problem: ChangeProblemSchema,
    sent: SentSchema,
  },
  Opened: {},
  PickedType: { type: AttributeForm.Type },
  RequestedClose: {},
  SubmittedForm: {},
  SucceededRunEnterAttribute: { sent: SentSchema },
});

const start = () => ({ form: AttributeForm.empty(), problem: Option.none() });

const isOpenSince = (
  {
    model,
    props,
  }: {
    readonly model: { readonly opening: number };
    readonly props: { readonly isOpen: boolean };
  },
  { opening }: typeof SentSchema.Type
) => props.isOpen && model.opening === opening;

const isWritten = (
  form: typeof AttributeForm.State.Type,
  { opening: _opening, ...sent }: typeof SentSchema.Type
) => Option.exists(AttributeForm.value(form), Equal.equals(sent));

const EnterAttributeNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: AttributeForm.State,
    opening: Schema.Natural,
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "EnterAttribute",
  props: Schema.Struct({ isOpen: Schema.Boolean, projectId: ProjectIdSchema }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ ...start(), opening: 0 }),
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    ChangedField: (state, { field, text }) =>
      state.evolve({ form: AttributeForm.change(field, text) }),
    FailedRunEnterAttribute: (state, { problem, sent }) =>
      isOpenSince(state, sent)
        ? state.evolve({ problem: Option.some(problem) })
        : state.emit(
            Events.RefusedAttribute({ name: sent.attribute, problem })
          ),
    Opened: (state) =>
      state.set({ ...start(), opening: state.model.opening + 1 }),
    PickedType: (state, { type }) =>
      state.evolve({ form: AttributeForm.pick(type) }),
    RequestedClose: (state) => state.emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const form = AttributeForm.submit(state.model.form);
      const next = state.evolve({ form: () => form, problem: Option.none() });

      return Option.match(AttributeForm.value(form), {
        onNone: () => next,
        onSome: (written) => {
          const sent = { ...written, opening: state.model.opening };

          return next.run(
            RunEnterAttribute.make({
              ...written,
              projectId: state.props.projectId,
            }).pipe(
              answer({
                onProblem: (problem) =>
                  Message.FailedRunEnterAttribute({ problem, sent }),
                onSuccess: () => Message.SucceededRunEnterAttribute({ sent }),
              })
            )
          );
        },
      });
    },
    SucceededRunEnterAttribute: (state, { sent }) =>
      state.emit(
        Events.EnteredAttribute({
          isAsking:
            isOpenSince(state, sent) && isWritten(state.model.form, sent),
          name: sent.attribute,
        })
      ),
  },
  view: (html, { form, problem }) => {
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const { type } = form.values;
    const problems = AttributeForm.problems(form);

    const fieldFor = (field: typeof AttributeForm.Field.Type) => ({
      error: problems[field].pipe(
        Option.map((wrong) => texts.text(`attributes.${wrong}`)),
        Option.getOrUndefined
      ),
      key: field,
      label: texts.text(`attributes.${field}`),
      onUpdate: (text: string) => Message.ChangedField({ field, text }),
      value: form.values[field],
    });

    const fields = () => [
      TextField(html, {
        ...fieldFor("attribute"),
        element: html.input.attrs({
          autocapitalize: "none",
          spellcheck: "false",
        }),
        hint: texts.text("attributes.attributeHint"),
      }),
      TextField(html, {
        ...fieldFor("kind"),
        element: html.input.attrs({
          autocapitalize: "none",
          spellcheck: "false",
        }),
        hint: texts.text("attributes.kindHint"),
      }),
      RadioList(html, {
        items: Arr.map(AttributeForm.Type.literals, (value) => ({
          hint: texts.text(`attributes.typeHints.${value}`),
          label: texts.text(`attributes.types.${value}`),
          value,
        })),
        label: texts.text("attributes.type"),
        name: "attribute-type",
        onPick: (picked) => Message.PickedType({ type: picked }),
        value: type,
      }),
      type === "values" &&
        TextAreaField(html, {
          ...fieldFor("values"),
          element: html.textarea.attrs({
            autocapitalize: "none",
            spellcheck: "false",
          }),
          hint: texts.text("attributes.valuesHint"),
        }),
    ];

    return Dialog(html, {
      children: (close) => [
        DialogForm(html, {
          close,
          i18n,
          children: fields(),
          isBusy: html.isRunning(RunEnterAttribute),
          onSubmit: Message.SubmittedForm(),
          problem: whyUnchangedIfAny(i18n, problem),
          submit: texts.text("attributes.submit"),
        }),
      ],
      description: texts.text("attributes.enterLead"),
      isOpen: html.props.isOpen,
      onToggle: () => Message.RequestedClose(),
      title: texts.text("attributes.enter"),
    });
  },
});

/**
 * The form for an attribute that no app describes yet, empty each time it opens. The person can close
 * it while the server works, and write the next one, also about the same attribute. So only with `isAsking`
 * everything in the form is saved, and `RefusedAttribute` comes instead of a problem in a form that closed.
 */
export const EnterAttribute = EnterAttributeNoDeps.pipe(
  Component.provide(changeLayer(RunEnterAttribute))
);
