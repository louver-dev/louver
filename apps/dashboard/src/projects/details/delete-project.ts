import { ProjectSchema } from "@louver/contracts/project/project";
import { Button } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { Change, ChangeQuestion } from "../changes/change-question.ts";
import { LeaveProject } from "../changes/leave-project.ts";

const Events = UiSchema.TaggedEnum({ Deleted: {} });

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Deleted: {},
  PressedDelete: {},
});

const DeleteProjectNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  name: "DeleteProject",
  props: Schema.Struct({ project: ProjectSchema }),
  reads: { i18n: Texts },
  slots: ["contents"],
}).make({
  init: () => ({ isOpen: false }),
  update: {
    Closed: (state) => state.evolve({ isOpen: false }),
    Deleted: (state) =>
      state
        .emit(Events.Deleted())
        .run(LeaveProject.make().pipe(Command.asNoop)),
    PressedDelete: (state) => state.evolve({ isOpen: true }),
  },
  view: (html, { isOpen }) => {
    const { id: projectId, key, name } = html.props.project;
    const texts = settingsTexts(html.reads.i18n);
    const confirm = texts.text("project.confirmDelete");

    return html.div.children(
      Button(html, {
        isDanger: true,
        onPress: Message.PressedDelete(),
      }).children(confirm),
      ChangeQuestion(html, {
        onEmit: {
          Closed: () => Message.Closed(),
          Done: () => Message.Deleted(),
        },
        props: {
          confirm,
          isOpen,
          change: Change.DeleteProject({ projectId }),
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
