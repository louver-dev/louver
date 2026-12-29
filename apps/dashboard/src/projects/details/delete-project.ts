import { ProjectSchema } from "@louver/contracts/project/project";
import { Button } from "@louver/ui/button";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { Change, ChangeQuestion } from "../changes/change-question.ts";
import { LeaveProject } from "../changes/leave-project.ts";

const Events = UiSchema.TaggedEnum({ DeletedProject: {} });

const Message = UiSchema.TaggedEnum({
  DeletedProject: {},
  PressedDelete: {},
  RefusedDeletion: { problem: ChangeProblemSchema },
  RequestedCloseQuestion: {},
});

const DeleteProjectNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "DeleteProject",
  props: Schema.Struct({ project: ProjectSchema }),
  reads: { i18n: Texts },
  restore: false,
  slots: ["contents"],
}).make({
  init: () => ({ isOpen: false, problem: Option.none() }),
  update: {
    DeletedProject: (state) =>
      state
        .emit(Events.DeletedProject())
        .run(LeaveProject.make().pipe(Command.asNoop)),
    PressedDelete: (state) =>
      state.set({ isOpen: true, problem: Option.none() }),
    RefusedDeletion: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem) }),
    RequestedCloseQuestion: (state) => state.evolve({ isOpen: false }),
  },
  view: (html, { isOpen, problem }) => {
    const { id: projectId, key, name } = html.props.project;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);
    const confirm = texts.text("project.confirmDelete");

    return html.div.children(
      Button(html, {
        isDanger: true,
        onPress: Message.PressedDelete(),
      }).children(confirm),
      html.p
        .attr("role", "alert")
        .class("text-danger not-empty:mt-3")
        .children(
          problem.pipe(
            Option.map((why) => whyUnchanged(i18n, why)),
            Option.getOrUndefined
          )
        ),
      ChangeQuestion(html, {
        onEmit: {
          MadeChange: () => Message.DeletedProject(),
          RefusedChange: ({ problem: why }) =>
            Message.RefusedDeletion({ problem: why }),
          RequestedClose: () => Message.RequestedCloseQuestion(),
        },
        props: {
          confirm,
          isOpen,
          change: Change.DeleteProject({ name, ref: { projectId } }),
          isBusy: html.isRunning(LeaveProject),
          needsKey: {
            label: texts.text("project.deleteKey", { key }),
            wanted: key,
            wrong: texts.text("project.keyWrong"),
          },
          text: texts.text("project.deleteLead"),
          title: texts.text("project.deleteTitle", { name }),
        },
        slots: { note: isOpen && html.slots.contents },
      })
    );
  },
});

/**
 * A button that asks for the key of a project, deletes it, and then opens the start page. The
 * `contents` stand in the question and say what goes away with the project.
 */
export const DeleteProject = DeleteProjectNoDeps.pipe(
  Component.provide(LeaveProject.layer)
);
