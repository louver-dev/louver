import { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import {
  MemberRefSchema,
  MemberSchema,
} from "@louver/contracts/project/member";
import { SdkKeyRefSchema } from "@louver/contracts/sdk/key";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { KeyQuestion } from "../../components/form/key-question.ts";
import { Question } from "../../components/question.ts";
import { changeLayer } from "../../session/change-layer.ts";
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

/** A change of the settings that needs a question first. */
export const Change = UiSchema.TaggedEnum({
  DeleteEnvironment: EnvironmentRefSchema.fields,
  DeleteProject: Struct.pick(EnvironmentRefSchema.fields, ["projectId"]),
  DeleteSdkKey: SdkKeyRefSchema.fields,
  RemoveMember: MemberRefSchema.fields,
  SetRole: MemberSchema.fields,
});

const Events = UiSchema.TaggedEnum({ Closed: {}, Done: {} });

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Confirmed: {},
  Done: {},
  Failed: { problem: ChangeProblemSchema },
});

const answered = answer({
  onProblem: (problem) =>
    problem === "missing" ? Message.Done() : Message.Failed({ problem }),
  onSuccess: () => Message.Done(),
});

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
    Confirmed: (state) =>
      state.evolve({ problem: Option.none() }).run(
        Change.match(state.props.change, {
          DeleteEnvironment: ({ _tag, ...ref }) =>
            RunDeleteEnvironment.make(ref).pipe(answered),
          DeleteProject: ({ _tag, ...ref }) =>
            RunDeleteProject.make(ref).pipe(answered),
          DeleteSdkKey: ({ _tag, ...ref }) =>
            RunDeleteSdkKey.make(ref).pipe(answered),
          RemoveMember: ({ _tag, ...ref }) =>
            RunRemoveMember.make(ref).pipe(answered),
          SetRole: ({ _tag, ...member }) =>
            RunSetRole.make(member).pipe(answered),
        })
      ),
    Done: (state) => state.emit(Events.Done()),
    Failed: (state, { problem }) =>
      state.evolve({ problem: Option.some(problem) }),
  },
  view: (html, model) => {
    const { confirm, isOpen, needsKey, text, title } = html.props;
    const { i18n } = html.reads;

    const isBusy = [
      html.props.isBusy,
      html.isRunning(RunDeleteEnvironment),
      html.isRunning(RunDeleteProject),
      html.isRunning(RunDeleteSdkKey),
      html.isRunning(RunRemoveMember),
      html.isRunning(RunSetRole),
    ].includes(true);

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
          onEmit: {
            Closed: () => Message.Closed(),
            Confirmed: () => Message.Confirmed(),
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
 * Keep it on the page until `Done` or `Closed`, and set `isBusy` for what you do after `Done`.
 */
export const ChangeQuestion = ChangeQuestionNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      changeLayer(RunDeleteEnvironment, reloadSettings),
      changeLayer(RunDeleteProject, reloadSettings),
      changeLayer(RunDeleteSdkKey, reloadSettings),
      changeLayer(RunRemoveMember, reloadSettings),
      changeLayer(RunSetRole, reloadSettings)
    )
  )
);
