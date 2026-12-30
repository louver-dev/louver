import { ProjectSchema } from "@louver/contracts/project/project";
import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ChangeProblemSchema } from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { whyUnchangedIfAny } from "#dashboard/projects/changes/why-unchanged.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  PressedDelete: {},
  RefusedDeletion: { problem: ChangeProblemSchema },
  RequestedCloseQuestion: {},
});

/**
 * A button that asks for the key of a project, and deletes it. Then the start page opens. The
 * `contents` stand in the question and say what goes away with the project.
 */
export const DeleteProject = Html.component({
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
      ErrorText(html).class("mt-3").children(whyUnchangedIfAny(i18n, problem)),
      ChangeQuestion(html, {
        onEmit: {
          MadeChange: Fn.constUndefined,
          RefusedChange: ({ problem: why }) =>
            Message.RefusedDeletion({ problem: why }),
          RequestedClose: () => Message.RequestedCloseQuestion(),
        },
        props: {
          confirm,
          isOpen,
          change: Change.DeleteProject({ name, ref: { projectId } }),
          needsKey: {
            label: texts.text("project.deleteKey", { key }),
            wanted: key,
            wrong: texts.text("project.keyWrong"),
          },
          text: texts.text("project.deleteLead"),
          title: texts.text("project.deleteTitle", { name }),
        },
        slots: { note: html.slots.contents },
      })
    );
  },
});
