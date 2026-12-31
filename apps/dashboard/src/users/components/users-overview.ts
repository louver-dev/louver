import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { SectionAround } from "#dashboard/components/list-section.ts";
import { Question } from "#dashboard/components/question.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { AppRoute } from "#dashboard/routes.ts";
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
import { KeptUsers, pagedUsers } from "./paged-users.ts";
import { UserList } from "./user-list.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedUsers: {},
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
  ToggledQuestion: { isOpen: Schema.Boolean },
  WantedMore: {},
});

const Title = Html.ref("UsersTitle", "h2");
const focusTitle = HtmlCommand.focus(Title, () => Component.noop);

const hasLostMenu = Option.exists(
  Schema.is(ChangeProblemSchema.pick(["gone", "lastOwner"]))
);

const isSame = Schema.toEquivalence(Change);

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    ...pagedUsers.model,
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
    problem: Schema.Option(ChangeProblemSchema),
  }),
  name: "UsersOverview",
  props: Schema.Struct({
    route: AppRoute.subset(["Users"]),
    user: UserSchema,
  }),
  queries: {
    ...pagedUsers.queries(() => Message.ArrivedUsers()),
    projects: { args: () => ({}), query: ListProjects },
  },
  reads: { i18n: Texts },
  restore: (model) => ({
    ...pagedUsers.restore(model),
    isAsking: false,
    link: { ...model.link, person: Option.none() },
    news: Option.none(),
  }),
});

const UsersOverviewNoDeps = Definition.make({
  init: () => ({
    ...pagedUsers.init,
    address: "",
    asked: Option.none(),
    invited: Option.none(),
    isAsking: false,
    link: { number: 0, person: Option.none() },
    news: Option.none(),
    problem: Option.none(),
  }),
  subscriptions: (page) => [pagedUsers.isReturning(page) && Router.unsettled],
  update: {
    ArrivedUsers: (state) => state.evolve(pagedUsers.heard(state)),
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
    PressedRetry: (state) => state.run(pagedUsers.retry(state)),
    ToggledQuestion: (state, { isOpen }) => {
      const next = state.evolve({ isAsking: isOpen });

      return !isOpen && hasLostMenu(state.model.problem)
        ? next.run(focusTitle)
        : next;
    },
    WantedMore: (state) => state.evolve(pagedUsers.more(state)),
  },
  view: (html, model) => {
    const { address, asked, invited, isAsking, link, news } = model;
    const { route, user } = html.props;
    const { i18n } = html.reads;
    const texts = usersTexts(i18n);
    const { current, projects } = html.queries;
    const shown = pagedUsers.read(html);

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
        SectionAround(html, {
          i18n,
          action: [
            InviteUser(html, {
              onEmit: {
                InvitedUser: (somebody) => Message.InvitedUser(somebody),
              },
              props: { address },
            }),
          ],
          content: Option.fromUndefinedOr(shown.page).pipe(
            Option.map((page) =>
              UserList(html, {
                onEmit: {
                  PickedAction: ({ action, user: { email, id, name } }) => {
                    const person = { email, id, name };

                    return action === "Link"
                      ? Message.AskedLink({ person })
                      : Message.AskedChange({
                          change: Change[action]({ person }),
                        });
                  },
                  WantedMore: () => Message.WantedMore(),
                },
                props: {
                  answer: shown.answer,
                  labelledBy: "all-users",
                  ownId: user.id,
                  page,
                  route,
                },
              })
            )
          ),
          count: shown.page?.total,
          id: "all-users",
          news: Option.map(news, ({ change, problem }) =>
            changeNews(i18n, change, { isOwn: isOwn(change), problem })
          ).pipe(Option.getOrUndefined),
          onRetry: Message.PressedRetry(),
          result: current,
          title: texts.text("all"),
          titleRef: Title,
        }),
        ...KeptUsers(html, {
          i18n,
          shown,
          onFailed: Message.PressedRetry(),
          result: current,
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
