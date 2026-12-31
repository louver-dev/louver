import { UserIdSchema, UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";

import { ListSection } from "#dashboard/components/list-section.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { oneOpen } from "#dashboard/components/page-state/one-open.ts";
import { Question } from "#dashboard/components/question.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import { ChangeUser } from "#dashboard/users/changes/change-user.ts";
import {
  changeNews,
  changeWords,
} from "#dashboard/users/changes/change-words.ts";
import {
  Change,
  ChangeProblemSchema,
  InvitedSchema,
  PersonSchema,
} from "#dashboard/users/changes/change.ts";
import { InviteUser } from "#dashboard/users/invite/invite-user.ts";
import { CreateLink } from "#dashboard/users/password-link/create-link.ts";
import { findPasswordPage } from "#dashboard/users/password-link/find-password-page.ts";

import { NextStep } from "./next-step.ts";
import { rightsOf, rightsQueries } from "./rights.ts";
import { UserTable } from "./user-table.ts";

const Message = UiSchema.TaggedEnum({
  AskedChange: { change: Change },
  AskedLink: { person: PersonSchema },
  ClosedNextStep: {},
  CompletedChangeUser: {
    change: Change,
    problem: Schema.Option(ChangeProblemSchema),
  },
  CompletedFindAddress: { address: Schema.String },
  ConfirmedChange: {},
  InvitedUser: InvitedSchema.fields,
  LostPerson: {},
  PressedRetry: {},
  ToggledMenu: { isOpen: Schema.Boolean, userId: UserIdSchema },
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const RetryPeople = loadAgain("users/RetryPeople", ListPeople);
const Title = Html.ref("UsersTitle", "h2");
const focusTitle = HtmlCommand.focus(Title, () => Component.noop);

const hasLostMenu = Option.exists(
  Schema.is(ChangeProblemSchema.pick(["gone", "lastOwner"]))
);

const isSame = Schema.toEquivalence(Change);

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    address: Schema.String,
    asked: Schema.Option(Change),
    invited: Schema.Option(InvitedSchema),
    isAsking: Schema.Boolean,
    link: Schema.Struct({
      number: Schema.Natural,
      person: Schema.Option(PersonSchema),
    }),
    news: Schema.Option(
      Schema.Struct({
        change: Change,
        problem: Schema.Option(ChangeProblemSchema),
      })
    ),
    openMenu: Schema.Option(UserIdSchema),
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "UsersOverview",
  props: Schema.Struct({ user: UserSchema }),
  queries: {
    ...rightsQueries,
    people: { args: () => ({}), query: ListPeople },
  },
  reads: { i18n: Texts },
  restore: (model) => ({
    ...model,
    isAsking: false,
    link: { ...model.link, person: Option.none() },
    news: Option.none(),
    openMenu: Option.none(),
  }),
});

const UsersOverviewNoDeps = Definition.make({
  init: () => ({
    address: "",
    asked: Option.none(),
    invited: Option.none(),
    isAsking: false,
    link: { number: 0, person: Option.none() },
    news: Option.none(),
    openMenu: Option.none(),
    problem: Option.none(),
  }),
  update: {
    AskedChange: (state, { change }) =>
      state.evolve({
        asked: Option.some(change),
        isAsking: true,
        news: Option.none(),
        problem: Option.none(),
      }),
    AskedLink: (state, { person }) =>
      state.evolve({
        link: ({ number }) => ({
          number: number + 1,
          person: Option.some(person),
        }),
        news: Option.none(),
      }),
    ClosedNextStep: (state) =>
      state.evolve({ invited: Option.none() }).run(focusTitle),
    CompletedChangeUser: (state, { change, problem }) => {
      const { asked, isAsking } = state.model;

      const isInSight =
        isAsking && Option.exists(asked, (other) => isSame(other, change));

      if (Option.isSome(problem) && isInSight) {
        return state.evolve({ problem });
      }

      const informed = state.evolve({
        invited: Option.filter(
          ({ person }) =>
            Option.isSome(problem) || person.id !== change.person.id
        ),
        isAsking: isAsking && !isInSight,
        news: Option.some({ change, problem }),
      });

      return isInSight ? informed.run(focusTitle) : informed;
    },
    CompletedFindAddress: (state, { address }) => state.evolve({ address }),
    ConfirmedChange: (state) =>
      Option.match(state.model.asked, {
        onNone: () => state.model,
        onSome: (change) =>
          state.evolve({ problem: Option.none() }).run(
            ChangeUser.make({
              change,
              isOwn: change.person.id === state.props.user.id,
            }).pipe(
              Command.map((problem) =>
                Message.CompletedChangeUser({ change, problem })
              )
            )
          ),
      }),
    InvitedUser: (state, invited) =>
      state.evolve({ invited: Option.some(invited), news: Option.none() }),
    LostPerson: (state) => state.run(focusTitle),
    PressedRetry: (state) => state.run(RetryPeople.make()),
    ToggledMenu: (state, { isOpen, userId }) =>
      state.evolve({
        openMenu: oneOpen(userId, isOpen),
      }),
    ToggledQuestion: (state, { isOpen }) => {
      const next = state.evolve({ isAsking: isOpen });

      return !isOpen && hasLostMenu(state.model.problem)
        ? next.run(focusTitle)
        : next;
    },
  },
  view: (html, model) => {
    const { address, asked, invited, isAsking, link, news } = model;
    const { user } = html.props;
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);
    const { members, people, projects } = html.queries;

    const isOwn = ({ person }: typeof Change.Type) => person.id === user.id;

    return html.div
      .onMount(
        findPasswordPage.pipe(
          Mount.map((found) => Message.CompletedFindAddress({ address: found }))
        )
      )
      .children(
        html.div.attr("role", "status").children(
          Option.match(invited, {
            onNone: () => false,
            onSome: (somebody) =>
              NextStep(html, {
                i18n,
                projects,
                invited: somebody,
                onClose: Message.ClosedNextStep(),
              }),
          })
        ),
        ListSection(html, {
          i18n,
          action: [
            InviteUser(html, {
              onEmit: {
                InvitedUser: (somebody) => Message.InvitedUser(somebody),
              },
              props: { address },
            }),
          ],
          empty: texts.text("none"),
          hasCount: true,
          id: "all-users",
          list: ({ items }) =>
            UserTable(html, {
              i18n,
              items,
              labelledBy: "all-users",
              onPick: (action, { id, name }) => {
                const person = { id, name };

                return action === "Link"
                  ? Message.AskedLink({ person })
                  : Message.AskedChange({ change: Change[action]({ person }) });
              },
              onToggle: (userId, isOpen) =>
                Message.ToggledMenu({ isOpen, userId }),
              openId: Option.getOrUndefined(model.openMenu),
              ownId: user.id,
              rightsOf: rightsOf(i18n, { members, projects }),
            }),
          news: Option.map(news, ({ change, problem }) =>
            changeNews(i18n, change, { isOwn: isOwn(change), problem })
          ).pipe(Option.getOrUndefined),
          onRetry: Message.PressedRetry(),
          result: people,
          title: texts.text("all"),
          titleRef: Title,
        }),
        Option.match(link.person, {
          onNone: () => false,
          onSome: (person) =>
            CreateLink(html, {
              key: `${link.number}`,
              onEmit: { LostPerson: () => Message.LostPerson() },
              props: { address, person },
            }),
        }),
        Option.match(asked, {
          onNone: () => false,
          onSome: (change) =>
            Question(html, {
              ...changeWords(i18n, change, isOwn(change)),
              i18n,
              isBusy: html.isRunning(ChangeUser, { change }),
              isOpen: isAsking,
              onConfirm: Message.ConfirmedChange(),
              onToggle: (isOpen) => Message.ToggledQuestion({ isOpen }),
              problem: Option.map(model.problem, (reason) =>
                texts.text(`problem.${reason}`)
              ).pipe(Option.getOrUndefined),
            }),
        })
      );
  },
});

/** Everyone who can sign in to the installation, with everything that an owner does with their accounts. `user` is the signed-in owner. */
export const UsersOverview = UsersOverviewNoDeps.pipe(
  Component.provide(ChangeUser.layer)
);
