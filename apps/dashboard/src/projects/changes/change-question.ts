import { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import {
  MemberRefSchema,
  MemberSchema,
} from "@louver/contracts/project/member";
import { SdkKeyRefSchema } from "@louver/contracts/sdk/key";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { KeyQuestion } from "../../components/form/key-question.ts";
import { Question } from "../../components/question.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { TabEvent } from "../../session/tab-events.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  answer,
  reloadSettings,
  whyUnchanged,
} from "./change-problem.ts";
import { RunDeleteEnvironment } from "./environment.ts";
import { RunRemoveMember } from "./member.ts";
import { RunDeleteProject } from "./project.ts";
import { RunSetRole } from "./role.ts";
import { RunDeleteSdkKey } from "./sdk-key.ts";

const { projectId } = EnvironmentRefSchema.fields;

/** A change of the settings that needs a question first. The `name` is that of the thing or the person. */
export const Change = UiSchema.TaggedEnum({
  DeleteEnvironment: { name: Schema.String, ref: EnvironmentRefSchema },
  DeleteProject: { name: Schema.String, ref: Schema.Struct({ projectId }) },
  DeleteSdkKey: { name: Schema.String, ref: SdkKeyRefSchema },
  RemoveMember: { name: Schema.String, ref: MemberRefSchema },
  SetRole: { name: Schema.String, ref: MemberSchema },
});

const isSame = Schema.toEquivalence(Change);

const Events = UiSchema.TaggedEnum({
  Closed: {},
  Done: { change: Change, isAsking: Schema.Boolean },
  Refused: { name: Schema.String, problem: ChangeProblemSchema },
});

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Confirmed: {},
  Done: { change: Change },
  Failed: { change: Change, problem: ChangeProblemSchema },
});

const answerTo = (change: typeof Change.Type) =>
  answer({
    onProblem: (problem) =>
      problem === "missing"
        ? Message.Done({ change })
        : Message.Failed({ change, problem }),
    onSuccess: () => Message.Done({ change }),
  });

const isAsking = (
  props: { readonly change: typeof Change.Type; readonly isOpen: boolean },
  change: typeof Change.Type
) => props.isOpen && isSame(props.change, change);

const ChangeQuestionNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ problem: Schema.Option(ChangeProblemSchema) }),
  name: "ChangeQuestion",
  props: Schema.Struct({
    change: Change,
    confirm: Schema.String,
    isBusy: Schema.optional(Schema.Boolean),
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
  slots: ["note"],
}).make({
  init: () => ({ problem: Option.none() }),
  update: {
    Closed: (state) =>
      state.evolve({ problem: Option.none() }).emit(Events.Closed()),
    Confirmed: (state) => {
      const { change } = state.props;
      const answered = answerTo(change);

      return state.evolve({ problem: Option.none() }).run(
        Change.match(change, {
          DeleteEnvironment: ({ ref }) =>
            RunDeleteEnvironment.make(ref).pipe(answered),
          DeleteProject: ({ ref }) => RunDeleteProject.make(ref).pipe(answered),
          DeleteSdkKey: ({ ref }) => RunDeleteSdkKey.make(ref).pipe(answered),
          RemoveMember: ({ ref }) => RunRemoveMember.make(ref).pipe(answered),
          SetRole: ({ ref }) => RunSetRole.make(ref).pipe(answered),
        })
      );
    },
    Done: (state, { change }) =>
      state.emit(
        Events.Done({ change, isAsking: isAsking(state.props, change) })
      ),
    Failed: (state, { change, problem }) =>
      isAsking(state.props, change)
        ? state.evolve({ problem: Option.some(problem) })
        : state.emit(Events.Refused({ name: change.name, problem })),
  },
  view: (html, model) => {
    const { change, confirm, isOpen, needsKey, text, title } = html.props;
    const { i18n } = html.reads;

    const isBusy =
      html.props.isBusy === true ||
      Change.match(change, {
        DeleteEnvironment: ({ ref }) =>
          html.isRunning(RunDeleteEnvironment, ref),
        DeleteProject: ({ ref }) => html.isRunning(RunDeleteProject, ref),
        DeleteSdkKey: ({ ref }) => html.isRunning(RunDeleteSdkKey, ref),
        RemoveMember: ({ ref }) => html.isRunning(RunRemoveMember, ref),
        SetRole: ({ ref }) => html.isRunning(RunSetRole, ref),
      });

    const problem = model.problem.pipe(
      Option.map((why) => whyUnchanged(i18n, why)),
      Option.getOrUndefined
    );

    return needsKey === undefined
      ? Question(html, {
          confirm,
          i18n,
          isBusy,
          isOpen,
          problem,
          text,
          title,
          onConfirm: Message.Confirmed(),
          onToggle: () => Message.Closed(),
        })
      : KeyQuestion(html, {
          key: needsKey.wanted,
          onEmit: {
            Confirmed: () => Message.Confirmed(),
            RequestedClose: () => Message.Closed(),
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
 * Asks before a `change`, and then makes it. `Done` comes when the server made it, and also when
 * the thing was already gone. If the server refuses, the question stays and says why. With
 * `needsKey`, the person has to enter a key first, and the `note` stands above it.
 *
 * The person can close the question while the server works, and open another one. So `Done` names
 * the change, and only with `isAsking` its question is still open: close it then, and set `isBusy`
 * for what you do before that. `Refused` comes instead of a problem in the question. Use one for all
 * changes of a part, and keep it on the page.
 */
export const ChangeQuestion = ChangeQuestionNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      changeLayer(RunDeleteEnvironment, reloadSettings, ({ environmentId }) =>
        TabEvent.Deleted({ id: environmentId })
      ),
      changeLayer(RunDeleteProject, reloadSettings, ({ projectId: id }) =>
        TabEvent.Deleted({ id })
      ),
      changeLayer(RunDeleteSdkKey, reloadSettings),
      changeLayer(RunRemoveMember, reloadSettings),
      changeLayer(RunSetRole, reloadSettings)
    )
  )
);
