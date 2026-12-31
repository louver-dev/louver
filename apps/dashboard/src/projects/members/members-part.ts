import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "#dashboard/components/form/add-button.ts";
import {
  ListSection,
  focusAfter,
  focusAfterClose,
} from "#dashboard/components/list-section.ts";
import {
  opening,
  problemNews,
  whenBack,
  whenRightsGo,
} from "#dashboard/projects/changes/change-news.ts";
import {
  ChangeProblemSchema,
  ReloadSettings,
  answer,
} from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { RunSetRole } from "#dashboard/projects/changes/role.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { AddMember } from "./add-member.ts";
import { memberQuestion } from "./member-question.ts";
import { MemberTable, personName } from "./member-table.ts";
import { PersonSchema, sortPeople } from "./person.ts";

const News = UiSchema.TaggedEnum({
  Added: { name: Schema.String },
  FoundMember: { name: Schema.String, role: ProjectRoleSchema },
  NotAdded: { name: Schema.String, problem: ChangeProblemSchema },
  Removed: { name: Schema.String },
  Unchanged: { name: Schema.String, problem: ChangeProblemSchema },
});

const { GiveUpRole, RemoveMember, SetRole } = Change.cases;

const Message = UiSchema.TaggedEnum({
  AddedMember: { isAsking: Schema.Boolean, name: Schema.String },
  FoundMember: {
    isAsking: Schema.Boolean,
    name: Schema.String,
    role: ProjectRoleSchema,
  },
  LostRights: {},
  MadeChange: { change: Change, isAsking: Schema.Boolean },
  PickedRole: { person: PersonSchema, role: ProjectRoleSchema },
  PressedAdd: {},
  PressedRemove: { person: PersonSchema },
  PressedRetry: {},
  RefusedChange: { name: Schema.String, problem: ChangeProblemSchema },
  RefusedMember: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
});

const Title = Html.ref("MembersTitle", "h2");

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    asked: Schema.Option(Schema.Union([GiveUpRole, RemoveMember, SetRole])),
    dialog: Schema.Literals(["add", "none", "question"]),
    news: Schema.Option(News),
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
  restore: whenBack,
});

const MembersPartNoDeps = Definition.make({
  init: () => ({
    asked: Option.none(),
    dialog: "none",
    news: Option.none(),
  }),
  onPropsChange: whenRightsGo(() => Message.LostRights()),
  update: {
    AddedMember: (state, { isAsking, name }) =>
      state.evolve({
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some(News.Added({ name })),
      }),
    FoundMember: (state, { isAsking, name, role }) =>
      state.evolve({
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some(News.FoundMember({ name, role })),
      }),
    LostRights: (state) => state.run(...focusAfter(Title, state.model.dialog)),
    MadeChange: (state, { change, isAsking }) => {
      const dialog = isAsking ? "none" : state.model.dialog;

      return state
        .evolve({
          dialog: () => dialog,
          news: (news) =>
            Change.guards.RemoveMember(change)
              ? Option.some(News.Removed({ name: change.name }))
              : news,
        })
        .run(...focusAfter(Title, dialog));
    },
    PickedRole: (state, { person, role }) => {
      const { project, user } = state.props;
      const name = personName(state.reads.i18n, person);
      const member = { role, projectId: project.id, userId: person.id };

      if (person.id === user.id) {
        return state.set({
          ...opening("question"),
          asked: Option.some(Change.SetRole({ name, ref: member })),
        });
      }

      return state.evolve({ news: Option.none() }).run(
        RunSetRole.make(member).pipe(
          answer({
            onProblem: (problem) => Message.RefusedChange({ name, problem }),
            onSuccess: () => Component.noop,
          })
        )
      );
    },
    PressedAdd: (state) => state.evolve(opening("add")),
    PressedRemove: (state, { person }) => {
      const { project, user } = state.props;

      const about = {
        name: personName(state.reads.i18n, person),
        ref: { projectId: project.id, userId: person.id },
      };

      return state.set({
        ...opening("question"),
        asked: Option.some(
          person.id === user.id
            ? Change.GiveUpRole(about)
            : Change.RemoveMember(about)
        ),
      });
    },
    PressedRetry: (state) => state.run(ReloadSettings.make()),
    RefusedChange: (state, { name, problem }) =>
      state.evolve({ news: Option.some(News.Unchanged({ name, problem })) }),
    RefusedMember: (state, about) =>
      state.evolve({ news: Option.some(News.NotAdded(about)) }),
    RequestedCloseDialog: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(...focusAfterClose(Title, "none", state.props)),
  },
  view: (html, { asked, dialog, news }) => {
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
                  onRemove: (person) => Message.PressedRemove({ person }),
                }
              : undefined,
            labelledBy: "members",
            ownRole: asked.pipe(
              Option.filter(Change.guards.SetRole),
              Option.filter(() => dialog === "question"),
              Option.map(({ ref }) => ref.role)
            ),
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
              NotAdded: (about) => problemNews(i18n, "members.notAdded", about),
              Removed: (about) => texts.text("members.gone", about),
              Unchanged: (about) => problemNews(i18n, "unchanged", about),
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
          AddedMember: (added) => Message.AddedMember(added),
          FoundMember: (found) => Message.FoundMember(found),
          RefusedMember: (refused) => Message.RefusedMember(refused),
          RequestedClose: () => Message.RequestedCloseDialog(),
        },
        props: {
          isEverybodyHere: AsyncResult.value(everybody).pipe(
            Option.exists(({ others }) => Arr.isReadonlyArrayEmpty(others))
          ),
          isOpen: dialog === "add",
          isOwner: user.owner,
          projectId: project.id,
        },
      }),
      Option.match(asked, {
        onNone: () => false,
        onSome: (change) =>
          ChangeQuestion(html, {
            onEmit: {
              MadeChange: (done) => Message.MadeChange(done),
              RefusedChange: (refused) => Message.RefusedChange(refused),
              RequestedClose: () => Message.RequestedCloseDialog(),
            },
            props: {
              ...memberQuestion(i18n, change),
              change,
              isOpen: dialog === "question",
            },
          }),
      })
    );
  },
});

/**
 * Everybody who can open a project, with everything that people who may change the members can do.
 * After a person removed themselves, the start page opens.
 */
export const MembersPart = MembersPartNoDeps.pipe(
  Component.provide(changeLayer(RunSetRole))
);
