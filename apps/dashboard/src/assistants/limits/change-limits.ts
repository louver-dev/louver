import type { AccessLimits } from "@louver/contracts/user/access-limits";
import { Dialog } from "@louver/ui/dialog";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ChangeResultSchema } from "#dashboard/assistants/change-access.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import {
  DialogForm,
  whenOpened,
} from "#dashboard/components/form/dialog-form.ts";
import { RefreshProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { chosenState, limitsQueries } from "./chosen-state.ts";
import { ChangingSchema, SavedSchema } from "./last-saved.ts";
import { LimitsFields } from "./limits-fields.ts";
import { LimitsChange, LimitsForm } from "./limits-form.ts";
import type { LimitsFormState } from "./limits-form.ts";
import { SaveLimits } from "./save-limits.ts";

const Events = UiSchema.TaggedEnum({
  FoundGone: { isAsking: Schema.Boolean, subject: Subject },
  RequestedClose: {},
  SavedLimits: {
    ...SavedSchema.fields,
    isAsking: Schema.Boolean,
  },
});

const Message = UiSchema.TaggedEnum({
  ChangedLimits: { change: LimitsChange },
  CompletedSaveLimits: {
    ...SavedSchema.fields,
    result: ChangeResultSchema,
  },
  Opened: {},
  PressedRetry: {},
  RequestedClose: {},
  SubmittedForm: {},
});

const start = ({ limits }: { readonly limits: AccessLimits }) => ({
  form: LimitsForm.edit(limits),
  hasFailed: false,
  waitsFor: Option.none(),
});

const ChangeLimitsNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    form: LimitsForm.Schema,
    hasFailed: Schema.Boolean,
    waitsFor: Schema.Option(Subject),
  }),
  name: "ChangeLimits",
  props: Schema.Struct({
    isOpen: Schema.Boolean,
    ...ChangingSchema.fields,
  }),
  queries: limitsQueries(
    ({
      model: { form },
      props: { isOpen },
    }: {
      readonly model: { readonly form: LimitsFormState };
      readonly props: { readonly isOpen: boolean };
    }) => Option.liftPredicate(form, () => isOpen)
  ),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: ({ props }) => start(props),
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    ChangedLimits: (state, { change }) =>
      state.evolve({ form: (form) => LimitsForm.change(form, change) }),
    CompletedSaveLimits: (state, { result, ...saved }) => {
      const { subject } = saved;
      const isAsking = Option.contains(state.model.waitsFor, subject);

      const answered = state.evolve({
        waitsFor: (waitsFor) => (isAsking ? Option.none() : waitsFor),
      });

      if (result === "gone") {
        return answered.emit(Events.FoundGone({ isAsking, subject }));
      }

      if (result === "done") {
        return answered.emit(
          Events.SavedLimits({
            ...saved,
            isAsking:
              isAsking && LimitsForm.holds(state.model.form, saved.limits),
          })
        );
      }

      return isAsking
        ? answered.evolve({ hasFailed: true })
        : state.run(SayUnsaved.make());
    },
    Opened: (state) => state.set(start(state.props)),
    PressedRetry: (state) => state.run(RefreshProjects.make()),
    RequestedClose: (state) =>
      state.evolve({ waitsFor: Option.none() }).emit(Events.RequestedClose()),
    SubmittedForm: (state) => {
      const known = chosenState(state.model.form, state.queries);
      const form = LimitsForm.submit(state.model.form, known);

      const next = state.evolve({ form: () => form, hasFailed: false });
      const { replaced, subject } = state.props;

      return Option.match(LimitsForm.value(form, known), {
        onNone: () => next,
        onSome: (limits) =>
          next.evolve({ waitsFor: Option.some(subject) }).run(
            SaveLimits.make({ limits, subject }).pipe(
              Command.map((answer) =>
                Message.CompletedSaveLimits({
                  ...answer,
                  limits,
                  replaced,
                  subject,
                })
              )
            )
          ),
      });
    },
  },
  view: (html, { form, hasFailed }) => {
    const { isOpen, subject } = html.props;
    const { i18n } = html.reads;
    const texts = limitsTexts(i18n);
    const known = chosenState(form, html.queries);

    return Dialog(html, {
      isOpen,
      children: (close) => [
        DialogForm(html, {
          close,
          i18n,
          children: [
            LimitsFields(html, {
              i18n,
              form,
              known,
              answers: html.queries,
              onChange: (change) => Message.ChangedLimits({ change }),
              onRetry: Message.PressedRetry(),
            }),
          ],
          isBlocked: known.isBlocked,
          isBusy: html.isRunning(SaveLimits, { subject }),
          onSubmit: Message.SubmittedForm(),
          problem: hasFailed ? i18n.text("form.unanswered") : undefined,
          submit: texts.text("save"),
        }),
      ],
      onToggle: () => Message.RequestedClose(),
      title: texts.text("change", { name: subject.name }),
    });
  },
});

/**
 * The form that changes what an assistant or a token can do. It starts with `limits` each time it
 * opens. Close it on `SavedLimits` and `FoundGone` if `isAsking` says that the person still waits for that answer.
 * It is false for `SavedLimits` if the person changed something during the save. Then the form stays open.
 */
export const ChangeLimits = ChangeLimitsNoDeps.pipe(
  Component.provide(SaveLimits.layer)
);
