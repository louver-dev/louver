import { TokenRowSchema } from "@louver/contracts/list/access/answer";
import { Button } from "@louver/ui/button";
import { Dialog } from "@louver/ui/dialog";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Subject } from "#dashboard/assistants/subject.ts";
import { DialogForm } from "#dashboard/components/form/dialog-form.ts";
import { RefreshProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { chosenState, limitsQueries } from "./chosen-state.ts";
import { LimitsFields } from "./limits-fields.ts";
import { LimitsChange, LimitsForm } from "./limits-form.ts";
import type { LimitsFormState } from "./limits-form.ts";
import { limitsSummary } from "./limits-summary.ts";
import { SaveLimits } from "./save-limits.ts";

const Message = UiSchema.TaggedEnum({
  ChangedLimits: { change: LimitsChange },
  CompletedSaveLimits: { isSaved: Schema.Boolean },
  PressedRetry: {},
  SubmittedForm: {},
  Toggled: { isOpen: Schema.Boolean },
});

const ChangeLimitsNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    form: LimitsForm.Schema,
    hasFailed: Schema.Boolean,
    isOpen: Schema.Boolean,
    isWaiting: Schema.Boolean,
  }),
  name: "ChangeLimits",
  props: Schema.Struct({
    ...Struct.pick(TokenRowSchema.fields, ["limits", "reach"]),
    subject: Subject,
  }),
  queries: limitsQueries(
    ({
      form,
      isOpen,
    }: {
      readonly form: LimitsFormState;
      readonly isOpen: boolean;
    }) => Option.liftPredicate(form, () => isOpen)
  ),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: ({ props }) => ({
    form: LimitsForm.edit(props.limits),
    hasFailed: false,
    isOpen: false,
    isWaiting: false,
  }),
  update: {
    ChangedLimits: (state, { change }) =>
      state.evolve({ form: (form) => LimitsForm.change(form, change) }),
    CompletedSaveLimits: (state, { isSaved }) => {
      if (state.model.isWaiting) {
        return state.evolve({
          hasFailed: !isSaved,
          isOpen: !isSaved,
          isWaiting: false,
        });
      }

      return isSaved ? state.model : state.run(SayUnsaved.make());
    },
    PressedRetry: (state) => state.run(RefreshProjects.make()),
    SubmittedForm: (state) => {
      const known = chosenState(state.model.form, state.queries);
      const form = LimitsForm.submit(state.model.form, known);

      const next = state.evolve({ form: () => form, hasFailed: false });
      const { subject } = state.props;

      return Option.match(LimitsForm.value(form, known), {
        onNone: () => next,
        onSome: (limits) =>
          next
            .evolve({ isWaiting: true })
            .run(
              SaveLimits.make({ limits, subject }).pipe(
                Command.map((isSaved) =>
                  Message.CompletedSaveLimits({ isSaved })
                )
              )
            ),
      });
    },
    Toggled: (state, { isOpen }) =>
      isOpen
        ? {
            isOpen,
            form: LimitsForm.edit(state.props.limits),
            hasFailed: false,
            isWaiting: false,
          }
        : state.evolve({ isOpen, isWaiting: false }),
  },
  view: (html, { form, hasFailed, isOpen }) => {
    const { subject } = html.props;
    const { i18n } = html.reads;
    const texts = limitsTexts(i18n);
    const known = chosenState(form, html.queries);
    const summary = limitsSummary(i18n, html.props);
    const [access, place] = summary;
    const title = texts.text("change", { name: subject.name });

    return Dialog(html, {
      isOpen,
      title,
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
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      trigger: (open) =>
        Button(html, { element: open, variant: "quiet" })
          .class("-ms-3 justify-self-start text-start font-normal")
          .attr("aria-label", `${title}: ${Arr.join(summary, ", ")}`)
          .children(
            html.span.children(
              html.span.class("block whitespace-nowrap").children(access),
              place !== undefined &&
                html.span.class("block text-sm text-soft").children(place)
            ),
            Icon(html, "pencil")
          ),
    });
  },
});

/** Says what an assistant or a token can do. A press on it opens the form that changes it. */
export const ChangeLimits = ChangeLimitsNoDeps.pipe(
  Component.provide(SaveLimits.layer)
);
