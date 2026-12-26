import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "../../components/form/add-button.ts";
import { ListSection } from "../../components/list-section.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import {
  ChangeProblemSchema,
  ReloadSettings,
  answer,
  reloadSettings,
  whyUnchanged,
} from "../changes/change-problem.ts";
import { Change, ChangeQuestion } from "../changes/change-question.ts";
import { LeaveProject } from "../changes/leave-project.ts";
import { RunSetRole } from "../changes/role.ts";
import { ListMembers } from "../queries/list-members.ts";
import { ListPeople } from "../queries/list-people.ts";
import { AddMember } from "./add-member.ts";
import { MemberTable, personName } from "./member-table.ts";
import { PersonSchema, sortPeople } from "./person.ts";

const News = UiSchema.TaggedEnum({
  Added: { name: Schema.String },
  FoundMember: { name: Schema.String, role: ProjectRoleSchema },
  Removed: { name: Schema.String },
  Unchanged: { name: Schema.String, problem: ChangeProblemSchema },
});

const Events = UiSchema.TaggedEnum({ Left: {} });

const Message = UiSchema.TaggedEnum({
  Added: { name: Schema.String },
  AskedToRemove: { person: PersonSchema },
  Closed: {},
  FoundMember: { name: Schema.String, role: ProjectRoleSchema },
  Lowered: {},
  PickedRole: { person: PersonSchema, role: ProjectRoleSchema },
  PressedAdd: {},
  PressedRetry: {},
  Refused: { name: Schema.String, problem: ChangeProblemSchema },
  Removed: { person: PersonSchema },
});

const Title = Html.ref("MembersTitle", "h2");

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    dialog: Schema.Literals(["add", "lower", "none", "remove"]),
    news: Schema.Option(News),
    role: Schema.Option(ProjectRoleSchema),
    subject: Schema.Option(PersonSchema),
  }),
  name: "MembersPart",
  props: Schema.Struct({
    canManage: Schema.Boolean,
    project: ProjectSchema,
    user: UserSchema,
  }),
  queries: {
    members: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListMembers,
    },
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
});

const MembersPartNoDeps = Definition.make({
  init: () => ({
    dialog: "none",
    news: Option.none(),
    role: Option.none(),
    subject: Option.none(),
  }),
  update: {
    Added: (state, { name }) =>
      state.evolve({ dialog: "none", news: Option.some(News.Added({ name })) }),
    AskedToRemove: (state, { person }) =>
      state.evolve({
        dialog: "remove",
        news: Option.none(),
        subject: Option.some(person),
      }),
    Closed: (state) => state.evolve({ dialog: "none" }),
    FoundMember: (state, { name, role }) =>
      state.evolve({
        dialog: "none",
        news: Option.some(News.FoundMember({ name, role })),
      }),
    Lowered: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(HtmlCommand.focus(Title, () => Component.noop)),
    PickedRole: (state, { person, role }) => {
      const next = state.evolve({
        news: Option.none(),
      });

      if (person.id === state.props.user.id) {
        return next.evolve({
          dialog: "lower",
          role: Option.some(role),
          subject: Option.some(person),
        });
      }

      const name = personName(state.reads.i18n, person);

      return next.run(
        RunSetRole.make({
          role,
          projectId: state.props.project.id,
          userId: person.id,
        }).pipe(
          answer({
            onProblem: (problem) => Message.Refused({ name, problem }),
            onSuccess: () => Component.noop,
          })
        )
      );
    },
    PressedAdd: (state) => state.evolve({ dialog: "add", news: Option.none() }),
    PressedRetry: (state) => state.run(ReloadSettings.make()),
    Refused: (state, { name, problem }) =>
      state.evolve({ news: Option.some(News.Unchanged({ name, problem })) }),
    Removed: (state, { person }) =>
      person.id === state.props.user.id
        ? state
            .emit(Events.Left())
            .run(LeaveProject.make().pipe(Command.asNoop))
        : state
            .evolve({
              dialog: "none",
              news: Option.some(
                News.Removed({ name: personName(state.reads.i18n, person) })
              ),
            })
            .run(ReloadSettings.make())
            .run(HtmlCommand.focus(Title, () => Component.noop)),
  },
  view: (html, { dialog, news, role, subject }) => {
    const { canManage, project, user } = html.props;
    const { members, people } = html.queries;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const everybody = AsyncResult.map(
      AsyncResult.all({ members, people }),
      (known) => sortPeople(known.members, known.people)
    );

    const shown = AsyncResult.map(everybody, (known) => known.people);

    return html.div.children(
      ListSection(html, {
        i18n,
        action: canManage
          ? [
              AddButton(html, {
                label: texts.text("members.add"),
                onPress: Message.PressedAdd(),
              }),
            ]
          : undefined,
        empty: "",
        id: "members",
        lead: texts.text("members.lead"),
        list: ({ items }) =>
          MemberTable(html, {
            i18n,
            items,
            controls: canManage
              ? {
                  isBusy: ({ id }) =>
                    html.isRunning(RunSetRole, { userId: id }),
                  onPick: (person, picked) =>
                    Message.PickedRole({ person, role: picked }),
                  onRemove: (person) => Message.AskedToRemove({ person }),
                }
              : undefined,
            labelledBy: "members",
            ownRole: dialog === "lower" ? role : Option.none(),
            userId: user.id,
          }),
        news: news.pipe(
          Option.map(
            News.match({
              Added: (about) => texts.text("members.added", about),
              FoundMember: ({ name, role: known }) =>
                texts.text("members.already", {
                  name,
                  role: texts.text(`members.roles.${known}`),
                }),
              Removed: (about) => texts.text("members.gone", about),
              Unchanged: ({ name, problem: why }) =>
                texts.text("unchanged", {
                  name,
                  problem: whyUnchanged(i18n, why),
                }),
            })
          ),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        result: shown,
        title: texts.text("members.title"),
        titleRef: Title,
      }),
      AddMember(html, {
        onEmit: {
          Added: ({ name }) => Message.Added({ name }),
          Closed: () => Message.Closed(),
          FoundMember: ({ name, role: known }) =>
            Message.FoundMember({ name, role: known }),
        },
        props: {
          isOpen: dialog === "add",
          isOwner: user.owner,
          people: AsyncResult.value(everybody).pipe(
            Option.map(({ others }) => others),
            Option.getOrElse(() => [])
          ),
          projectId: project.id,
        },
      }),
      Option.match(subject, {
        onNone: () => false,
        onSome: (person) => {
          const isSelf = person.id === user.id;
          const member = { projectId: project.id, userId: person.id };

          return html.div.key(person.id).children(
            ChangeQuestion(html, {
              key: "remove",
              onEmit: {
                Closed: () => Message.Closed(),
                Done: () => Message.Removed({ person }),
              },
              props: {
                change: Change.RemoveMember(member),
                confirm: texts.text(
                  isSelf ? "members.withdraw" : "members.remove"
                ),
                isBusy: html.isRunning(LeaveProject),
                isOpen: dialog === "remove",
                text: texts.text(
                  isSelf ? "members.withdrawText" : "members.removeText"
                ),
                title: isSelf
                  ? texts.text("members.withdrawTitle")
                  : texts.text("members.removeTitle", {
                      name: personName(i18n, person),
                    }),
              },
            }),
            Option.match(role, {
              onNone: () => false,
              onSome: (picked) =>
                ChangeQuestion(html, {
                  key: "lower",
                  onEmit: {
                    Closed: () => Message.Closed(),
                    Done: () => Message.Lowered(),
                  },
                  props: {
                    change: Change.SetRole({ ...member, role: picked }),
                    confirm: texts.text("members.lowerConfirm"),
                    isOpen: dialog === "lower",
                    text: texts.text("members.lowerText"),
                    title: texts.text("members.lowerTitle", {
                      role: texts.text(`members.roles.${picked}`),
                    }),
                  },
                }),
            })
          );
        },
      })
    );
  },
});

/**
 * Everybody who can open a project, with everything that people who may change the members can do.
 * `Left` says that the person removed themselves. The part then opens the start page.
 */
export const MembersPart = MembersPartNoDeps.pipe(
  Component.provide(changeLayer(RunSetRole, reloadSettings)),
  Component.provide(LeaveProject.layer)
);
