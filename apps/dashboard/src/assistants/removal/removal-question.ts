import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Subject } from "#dashboard/assistants/subject.ts";
import { Question } from "#dashboard/components/question.ts";
import { AccessKindSchema } from "#dashboard/projects/queries/project/list-access.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RemoveAccess } from "./remove-access.ts";

const Events = UiSchema.TaggedEnum({
  FoundGone: { isAsking: Schema.Boolean, subject: Subject },
  LostAnswer: { subject: Subject },
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  CompletedRemoveAccess: { isGone: Schema.Boolean, subject: Subject },
  ConfirmedRemoval: {},
  RequestedClose: {},
});

const RemovalQuestionNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ hasFailed: Schema.Boolean }),
  name: "RemovalQuestion",
  props: Schema.Struct({
    isOpen: Schema.Boolean,
    kind: AccessKindSchema,
    subject: Subject,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ hasFailed: false }),
  update: {
    CompletedRemoveAccess: (state, { isGone, subject }) => {
      const { isOpen, subject: asked } = state.props;
      const isAsking = isOpen && asked.id === subject.id;

      if (isGone) {
        return state.emit(Events.FoundGone({ isAsking, subject }));
      }

      return isAsking
        ? state.evolve({ hasFailed: true })
        : state.emit(Events.LostAnswer({ subject }));
    },
    ConfirmedRemoval: (state) => {
      const { subject } = state.props;

      return state
        .evolve({ hasFailed: false })
        .run(
          RemoveAccess.make({ subject }).pipe(
            Command.map((isGone) =>
              Message.CompletedRemoveAccess({ isGone, subject })
            )
          )
        );
    },
    RequestedClose: (state) =>
      state.evolve({ hasFailed: false }).emit(Events.RequestedClose()),
  },
  view: (html, { hasFailed }) => {
    const { isOpen, kind, subject } = html.props;
    const { i18n } = html.reads;
    const { text } = assistantsTexts(i18n);

    return Question(html, {
      i18n,
      isOpen,
      confirm: text(`${kind}.remove`),
      isBusy: html.isRunning(RemoveAccess, { subject }),
      onConfirm: Message.ConfirmedRemoval(),
      onToggle: () => Message.RequestedClose(),
      problem: hasFailed ? i18n.text("form.unanswered") : undefined,
      text: text(`${kind}.question`),
      title: text(`${kind}.questionTitle`, { name: subject.name }),
    });
  },
});

/**
 * Asks before it disconnects an assistant or deletes a token. `FoundGone` also comes for one that was
 * already gone. Without an answer, the question stays and says so.
 *
 * The person can close the question while the server works, and open another one. So only with
 * `isAsking` the question of this `subject` is still open: close it then. `LostAnswer` comes instead
 * of a problem in the question.
 */
export const RemovalQuestion = RemovalQuestionNoDeps.pipe(
  Component.provide(RemoveAccess.layer)
);
