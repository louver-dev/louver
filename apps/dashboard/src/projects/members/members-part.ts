import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { AddButton } from "#dashboard/components/form/add-button.ts";
import {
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
  answer,
} from "#dashboard/projects/changes/change-problem.ts";
import {
  Change,
  ChangeQuestion,
} from "#dashboard/projects/changes/change-question.ts";
import { RunSetRole } from "#dashboard/projects/changes/role.ts";
import { PagedSection } from "#dashboard/projects/components/paged-section.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { AddMember } from "./add-member.ts";
import { MemberList, PickedSchema, isLongList } from "./member-list.ts";
import { memberQuestion } from "./member-question.ts";
import { pagedMembers } from "./paged-members.ts";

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
  ArrivedMembers: {},
  FoundMember: {
    isAsking: Schema.Boolean,
    name: Schema.String,
    role: ProjectRoleSchema,
  },
  LostRights: {},
  MadeChange: { change: Change, isAsking: Schema.Boolean },
  PickedRole: { ...PickedSchema.fields, role: ProjectRoleSchema },
  PressedAdd: {},
  PressedRemove: PickedSchema.fields,
  PressedRetry: {},
  RefusedChange: { name: Schema.String, problem: ChangeProblemSchema },
  RefusedMember: { name: Schema.String, problem: ChangeProblemSchema },
  RequestedCloseDialog: {},
  WantedMore: {},
});

const Title = Html.ref("MembersTitle", "h2");

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    ...pagedMembers.model,
    asked: Schema.Option(Schema.Union([GiveUpRole, RemoveMember, SetRole])),
    dialog: Schema.Literals(["add", "none", "question"]),
    news: Schema.Option(News),
  }),
  name: "MembersPart",
  props: Schema.Struct({
    canManage: Schema.Boolean,
    project: ProjectSchema,
    route: AppRoute.subset(["Settings"]),
    user: UserSchema,
  }),
  queries: pagedMembers.queries(() => Message.ArrivedMembers()),
  reads: { i18n: Texts },
  restore: (model) => pagedMembers.restore(whenBack(model)),
});

const MembersPartNoDeps = Definition.make({
  init: () => ({
    ...pagedMembers.init,
    asked: Option.none(),
    dialog: "none",
    news: Option.none(),
  }),
  onPropsChange: whenRightsGo(() => Message.LostRights()),
  subscriptions: (page) => [pagedMembers.isReturning(page) && Router.unsettled],
  update: {
    AddedMember: (state, { isAsking, name }) =>
      state.evolve({
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some(News.Added({ name })),
      }),
    ArrivedMembers: (state) => state.evolve(pagedMembers.heard(state)),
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
    PickedRole: (state, { name, role, userId }) => {
      const { project, user } = state.props;
      const member = { projectId: project.id, role, userId };

      if (userId === user.id) {
        return state.evolve({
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
    PressedRemove: (state, { name, userId }) => {
      const { project, user } = state.props;
      const about = { name, ref: { projectId: project.id, userId } };

      return state.evolve({
        ...opening("question"),
        asked: Option.some(
          userId === user.id
            ? Change.GiveUpRole(about)
            : Change.RemoveMember(about)
        ),
      });
    },
    PressedRetry: (state) => state.run(pagedMembers.repeat(state)),
    RefusedChange: (state, { name, problem }) =>
      state.evolve({ news: Option.some(News.Unchanged({ name, problem })) }),
    RefusedMember: (state, about) =>
      state.evolve({ news: Option.some(News.NotAdded(about)) }),
    RequestedCloseDialog: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(...focusAfterClose(Title, "none", state.props)),
    WantedMore: (state) => state.evolve(pagedMembers.more(state)),
  },
  view: (html, { asked, dialog, news }) => {
    const { canManage, project, route, user } = html.props;
    const { current } = html.queries;
    const { i18n } = html.reads;
    const texts = settingsTexts(i18n);

    const shown = pagedMembers.read(html);

    return html.div.children(
      ...PagedSection(html, {
        i18n,
        shown,
        action: canManage
          ? [
              AddButton(html, {
                label: texts.text("members.add"),
                onPress: Message.PressedAdd(),
              }),
            ]
          : undefined,
        countOf: ({ total }) => (isLongList(total) ? total : undefined),
        list: (page) =>
          MemberList(html, {
            onEmit: {
              PickedRole: (picked) => Message.PickedRole(picked),
              PressedRemove: (pressed) => Message.PressedRemove(pressed),
              WantedMore: () => Message.WantedMore(),
            },
            props: {
              canManage,
              page,
              route,
              answer: shown.answer,
              busyIds: Arr.flatMap(page.rows, ({ id }) =>
                html.isRunning(RunSetRole, { userId: id }) ? [id] : []
              ),
              ownRole: asked.pipe(
                Option.filter(Change.guards.SetRole),
                Option.filter(() => dialog === "question"),
                Option.map(({ ref }) => ref.role)
              ),
              labelledBy: "members",
              userId: user.id,
            },
          }),
        id: "members",
        lead: texts.text("members.lead"),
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
        result: current,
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
          isEverybodyHere: shown.page?.isEverybodyHere === true,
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
