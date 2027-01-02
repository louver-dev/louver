import { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import {
  MemberRefSchema,
  MemberSchema,
} from "@louver/contracts/project/member";
import { AttributeRefSchema } from "@louver/contracts/sdk/contexts";
import { SdkKeyRefSchema } from "@louver/contracts/sdk/key";
import * as Equivalence from "effect/Equivalence";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { whenOpened } from "#dashboard/components/form/dialog-form.ts";
import { KeyQuestion } from "#dashboard/components/form/key-question.ts";
import { Question } from "#dashboard/components/question.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunDeleteAttribute } from "./attribute.ts";
import { ChangeProblemSchema, answer } from "./change-problem.ts";
import { RunDeleteEnvironment } from "./environment.ts";
import { RunGiveUpRole } from "./give-up-role.ts";
import { RunRemoveMember } from "./member.ts";
import { RunDeleteProject } from "./project.ts";
import { RunSetRole } from "./role.ts";
import { RunDeleteSdkKey } from "./sdk-key.ts";
import { whyUnchangedIfAny } from "./why-unchanged.ts";

const { projectId } = EnvironmentRefSchema.fields;

/** A change of the settings that needs a question first. The `name` is that of the thing or the person. */
export const Change = UiSchema.TaggedEnum({
  DeleteAttribute: {
    name: Schema.String,
    ref: Schema.Struct({ ...AttributeRefSchema.fields, projectId }),
  },
  DeleteEnvironment: { name: Schema.String, ref: EnvironmentRefSchema },
  DeleteProject: { name: Schema.String, ref: Schema.Struct({ projectId }) },
  DeleteSdkKey: { name: Schema.String, ref: SdkKeyRefSchema },
  GiveUpRole: { name: Schema.String, ref: MemberRefSchema },
  RemoveMember: { name: Schema.String, ref: MemberRefSchema },
  SetRole: { name: Schema.String, ref: MemberSchema },
});

const isSame = Equivalence.mapInput(
  Schema.toEquivalence(Change),
  (change: typeof Change.Type) => ({ ...change, name: "" })
);

const Events = UiSchema.TaggedEnum({
  MadeChange: { change: Change, isAsking: Schema.Boolean },
  RefusedChange: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  ConfirmedChange: {},
  FailedChange: { change: Change, problem: ChangeProblemSchema },
  Opened: {},
  RequestedClose: {},
  SucceededChange: { change: Change },
});

const answerTo = (change: typeof Change.Type) =>
  answer({
    onProblem: (problem) => Message.FailedChange({ change, problem }),
    onSuccess: () => Message.SucceededChange({ change }),
  });

const isAsking = (
  props: { readonly change: typeof Change.Type; readonly isOpen: boolean },
  change: typeof Change.Type
) => props.isOpen && isSame(props.change, change);

const losesProject = Change.isAnyOf(["DeleteProject", "GiveUpRole"]);

const ChangeQuestionNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    isLeaving: Schema.Boolean,
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "ChangeQuestion",
  props: Schema.Struct({
    change: Change,
    confirm: Schema.String,
    isOpen: Schema.Boolean,
    needsKey: Schema.optional(
      Schema.Struct({
        label: Schema.String,
        wanted: Schema.String,
        wrong: Schema.String,
      })
    ),
    text: Schema.String,
    title: Schema.String,
  }),
  reads: { i18n: Texts },
  restore: false,
  slots: ["note"],
}).make({
  init: () => ({ isLeaving: false, problem: Option.none() }),
  onPropsChange: whenOpened(() => Message.Opened()),
  update: {
    ConfirmedChange: (state) => {
      const { change } = state.props;
      const answered = answerTo(change);

      return state.evolve({ problem: Option.none() }).run(
        Change.match(change, {
          DeleteAttribute: ({ ref }) =>
            RunDeleteAttribute.make(ref).pipe(answered),
          DeleteEnvironment: ({ ref }) =>
            RunDeleteEnvironment.make(ref).pipe(answered),
          DeleteProject: ({ ref }) => RunDeleteProject.make(ref).pipe(answered),
          DeleteSdkKey: ({ ref }) => RunDeleteSdkKey.make(ref).pipe(answered),
          GiveUpRole: ({ ref }) => RunGiveUpRole.make(ref).pipe(answered),
          RemoveMember: ({ ref }) => RunRemoveMember.make(ref).pipe(answered),
          SetRole: ({ ref }) => RunSetRole.make(ref).pipe(answered),
        })
      );
    },
    FailedChange: (state, { change, problem }) =>
      isAsking(state.props, change)
        ? state.evolve({ problem: Option.some(problem) })
        : state.emit(Events.RefusedChange({ name: change.name, problem })),
    Opened: (state) => state.evolve({ problem: Option.none() }),
    RequestedClose: (state) => state.emit(Events.RequestedClose()),
    SucceededChange: (state, { change }) =>
      losesProject(change)
        ? state.evolve({ isLeaving: true })
        : state.emit(
            Events.MadeChange({
              change,
              isAsking: isAsking(state.props, change),
            })
          ),
  },
  view: (html, model) => {
    const { change, confirm, isOpen, needsKey, text, title } = html.props;
    const { i18n } = html.reads;

    const isBusy =
      model.isLeaving ||
      Change.match(change, {
        DeleteAttribute: ({ ref }) => html.isRunning(RunDeleteAttribute, ref),
        DeleteEnvironment: ({ ref }) =>
          html.isRunning(RunDeleteEnvironment, ref),
        DeleteProject: ({ ref }) => html.isRunning(RunDeleteProject, ref),
        DeleteSdkKey: ({ ref }) => html.isRunning(RunDeleteSdkKey, ref),
        GiveUpRole: ({ ref }) => html.isRunning(RunGiveUpRole, ref),
        RemoveMember: ({ ref }) => html.isRunning(RunRemoveMember, ref),
        SetRole: ({ ref }) => html.isRunning(RunSetRole, ref),
      });

    const problem = whyUnchangedIfAny(i18n, model.problem);

    return needsKey === undefined
      ? Question(html, {
          confirm,
          i18n,
          isBusy,
          isOpen,
          problem,
          text,
          title,
          onConfirm: Message.ConfirmedChange(),
          onToggle: () => Message.RequestedClose(),
        })
      : KeyQuestion(html, {
          key: needsKey.wanted,
          onEmit: {
            Confirmed: () => Message.ConfirmedChange(),
            RequestedClose: () => Message.RequestedClose(),
          },
          props: {
            confirm,
            isBusy,
            isOpen,
            problem,
            title,
            ...needsKey,
            lead: text,
          },
          slots: { note: html.slots.note },
        });
  },
});

/**
 * Asks before a `change`, and then makes it. `MadeChange` comes when the server made it, and also when
 * the thing was already gone. If the server refuses, the question stays and says why. With
 * `needsKey`, the person has to enter a key first, and the `note` stands above it.
 *
 * The person can close the question while the server works, and open another one. So `MadeChange` names
 * the change, and only with `isAsking` its question is still open: close it then. This also holds if the
 * thing got another name in the meantime. `MadeChange` does not come after the person deleted or left
 * the project: the question waits until the workspace opens the start page. `RefusedChange` comes
 * instead of a problem in the question. Use one for all changes of a part, and keep it on the page.
 */
export const ChangeQuestion = ChangeQuestionNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      RunDeleteEnvironment.live,
      RunDeleteProject.live,
      RunDeleteSdkKey.live,
      RunGiveUpRole.live,
      RunRemoveMember.live,
      changeLayer(RunDeleteAttribute),
      changeLayer(RunSetRole)
    )
  )
);
