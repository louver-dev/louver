import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "../../components/form/add-button.ts";
import { ListSection, focusAfter } from "../../components/list-section.ts";
import { changeLayer } from "../../session/change-layer.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { opening, whenRightsGo } from "../changes/change-news.ts";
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

const Events = UiSchema.TaggedEnum({ Left: {} });

const { RemoveMember, SetRole } = Change.cases;

const Message = UiSchema.TaggedEnum({
  Added: { isAsking: Schema.Boolean, name: Schema.String },
  AskedToRemove: { person: PersonSchema },
  Changed: { change: Change, isAsking: Schema.Boolean },
  Closed: {},
  FoundMember: {
    isAsking: Schema.Boolean,
    name: Schema.String,
    role: ProjectRoleSchema,
  },
  LostRights: {},
  NotAdded: { name: Schema.String, problem: ChangeProblemSchema },
  PickedRole: { person: PersonSchema, role: ProjectRoleSchema },
  PressedAdd: {},
  PressedRetry: {},
  Refused: { name: Schema.String, problem: ChangeProblemSchema },
});

const Title = Html.ref("MembersTitle", "h2");

const Definition = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    asked: Schema.Option(Schema.Union([RemoveMember, SetRole])),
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
});

const MembersPartNoDeps = Definition.make({
  init: () => ({
    asked: Option.none(),
    dialog: "none",
    news: Option.none(),
  }),
  onPropsChange: whenRightsGo(() => Message.LostRights()),
  update: {
    Added: (state, { isAsking, name }) =>
      state.evolve({
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some(News.Added({ name })),
      }),
    AskedToRemove: (state, { person }) =>
      state.set({
        ...opening("question"),
        asked: Option.some(
          Change.RemoveMember({
            name: personName(state.reads.i18n, person),
            ref: { projectId: state.props.project.id, userId: person.id },
          })
        ),
      }),
    Changed: (state, { change, isAsking }) => {
      if (
        Change.guards.RemoveMember(change) &&
        change.ref.userId === state.props.user.id
      ) {
        return state.emit(Events.Left()).run(LeaveProject.make());
      }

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
    Closed: (state) => {
      const next = state.evolve({ dialog: "none" });

      return state.props.canManage
        ? next
        : next.run(...focusAfter(Title, "none"));
    },
    FoundMember: (state, { isAsking, name, role }) =>
      state.evolve({
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some(News.FoundMember({ name, role })),
      }),
    LostRights: (state) => state.run(...focusAfter(Title, state.model.dialog)),
    NotAdded: (state, about) =>
      state.evolve({ news: Option.some(News.NotAdded(about)) }),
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
            onProblem: (problem) => Message.Refused({ name, problem }),
            onSuccess: () => Component.noop,
          })
        )
      );
    },
    PressedAdd: (state) => state.evolve(opening("add")),
    PressedRetry: (state) => state.run(ReloadSettings.make()),
    Refused: (state, { name, problem }) =>
      state.evolve({ news: Option.some(News.Unchanged({ name, problem })) }),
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
                  onRemove: (person) => Message.AskedToRemove({ person }),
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
              NotAdded: ({ name, problem: why }) =>
                texts.text("members.notAdded", {
                  name,
                  problem: whyUnchanged(i18n, why),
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
          Added: (added) => Message.Added(added),
          Closed: () => Message.Closed(),
          FoundMember: (found) => Message.FoundMember(found),
          Refused: (refused) => Message.NotAdded(refused),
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
      Option.match(asked, {
        onNone: () => false,
        onSome: (change) =>
          ChangeQuestion(html, {
            onEmit: {
              Closed: () => Message.Closed(),
              Done: (done) => Message.Changed(done),
              Refused: (refused) => Message.Refused(refused),
            },
            props: {
              ...memberQuestion(i18n, change, user.id),
              change,
              isBusy: html.isRunning(LeaveProject),
              isOpen: dialog === "question",
            },
          }),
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
