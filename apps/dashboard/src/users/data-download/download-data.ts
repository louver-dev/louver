import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Question } from "#dashboard/components/question.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import {
  ChangeProblemSchema,
  PersonSchema,
  changeProblem,
} from "#dashboard/users/changes/change.ts";

import { RunDownload } from "./run-download.ts";

const Events = UiSchema.TaggedEnum({ LostPerson: {} });

const Message = UiSchema.TaggedEnum({
  ConfirmedDownload: {},
  FailedRunDownload: { problem: ChangeProblemSchema },
  SucceededRunDownload: {},
  Toggled: { isOpen: Schema.Boolean },
});

const DownloadDataNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "DownloadData",
  props: Schema.Struct({ person: PersonSchema }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ isOpen: true, problem: Option.none() }),
  update: {
    ConfirmedDownload: (state) => {
      const about = usersTexts(state.reads.i18n).text("download.about");

      return state.evolve({ problem: Option.none() }).run(
        RunDownload.make({ about, userId: state.props.person.id }).pipe(
          Command.match({
            onFailure: (error) =>
              Message.FailedRunDownload({ problem: changeProblem(error) }),
            onSuccess: () => Message.SucceededRunDownload(),
          })
        )
      );
    },
    FailedRunDownload: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem) }),
    SucceededRunDownload: (state) => state.evolve({ isOpen: false }),
    Toggled: (state, { isOpen }) => {
      const next = state.evolve({ isOpen }).run(Command.interrupt(RunDownload));

      return Option.contains(state.model.problem, "gone")
        ? next.emit(Events.LostPerson())
        : next;
    },
  },
  view: (html, { isOpen, problem }) => {
    const { name } = html.props.person;
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);

    return Question(html, {
      i18n,
      isOpen,
      confirm: texts.text("download.action"),
      isBusy: html.isRunning(RunDownload),
      isDanger: false,
      onConfirm: Message.ConfirmedDownload(),
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
      problem: Option.map(problem, (reason) =>
        reason === "unavailable"
          ? i18n.text("form.unavailable")
          : texts.text(`problem.${reason}`)
      ).pipe(Option.getOrUndefined),
      text: texts.text("download.question", { name }),
      title: texts.text("download.title", { name }),
    });
  },
});

/** Asks an owner whether to download the data of `person`, and then gives them the file. Closing the question stops the download. `LostPerson` comes when it closes after the server said that the account is gone. */
export const DownloadData = DownloadDataNoDeps.pipe(
  Component.provide(RunDownload.live)
);
