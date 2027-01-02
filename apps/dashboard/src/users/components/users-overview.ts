import { UserSchema } from "@louver/contracts/user/user";
import { Check } from "@louver/ui/choices";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { Question } from "#dashboard/components/question.ts";
import { PagedSection } from "#dashboard/projects/components/paged-section.ts";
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
import { pagedUsers } from "./paged-users.ts";
import { UserList } from "./user-list.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedUsers: {},
  AskedChange: { change: Change },
  AskedLink: { person: PersonSchema },
  ClosedNextStep: {},
  CompletedChangeUser: {
    change: Change,
    problem: Schema.Option(ChangeProblemSchema),
    removeName: Schema.Boolean,
  },
  CompletedFindAddress: { address: Schema.String },
  ConfirmedChange: {},
  InvitedUser: InvitedSchema.fields,
  LostPerson: {},
  PressedRetry: {},
  ToggledName: {},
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
    removeName: Schema.Boolean,
  }),
  name: "UsersOverview",
  props: Schema.Struct({
    route: AppRoute.subset(["Users"]),
    user: UserSchema,
  }),
  queries: pagedUsers.queries(() => Message.ArrivedUsers()),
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
    removeName: false,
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
        removeName: false,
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
    CompletedChangeUser: (state, { change, problem, removeName }) => {
      const { asked, isAsking } = state.model;

      const isInSight =
        isAsking && Option.exists(asked, (other) => isSame(other, change));

      if (Option.isSome(problem) && isInSight) {
        return state.evolve({ problem, removeName });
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
    ConfirmedChange: (state) => {
      const { asked, removeName } = state.model;

      return Option.match(asked, {
        onNone: () => state.model,
        onSome: (change) =>
          state.evolve({ problem: Option.none() }).run(
            ChangeUser.make({
              change,
              removeName,
              isOwn: change.person.id === state.props.user.id,
            }).pipe(
              Command.map((problem) =>
                Message.CompletedChangeUser({ change, problem, removeName })
              )
            )
          ),
      });
    },
    InvitedUser: (state, invited) =>
      state.evolve({ invited: Option.some(invited), news: Option.none() }),
    LostPerson: (state) => state.run(focusTitle),
    PressedRetry: (state) => state.run(pagedUsers.retry(state)),
    ToggledName: (state) =>
      state.evolve({ removeName: (isPicked) => !isPicked }),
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
    const { current } = html.queries;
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
                key: "next-step",
                onEmit: { Closed: () => Message.ClosedNextStep() },
                props: { invited: somebody, page: AppRoute.print(route) },
              }),
          })
        ),
        ...PagedSection(html, {
          i18n,
          shown,
          action: [
            InviteUser(html, {
              onEmit: {
                InvitedUser: (somebody) => Message.InvitedUser(somebody),
              },
              props: { address },
            }),
          ],
          list: (page) =>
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
            }),
          id: "all-users",
          news: Option.map(news, ({ change, problem }) =>
            changeNews(i18n, change, { isOwn: isOwn(change), problem })
          ).pipe(Option.getOrUndefined),
          onRetry: Message.PressedRetry(),
          result: current,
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
          onSome: (change) => {
            const isRunning = (removeName: boolean) =>
              html.isRunning(ChangeUser, { change, removeName });

            const isTaking = isRunning(true);
            const isBusy = isTaking || isRunning(false);

            return Question(html, {
              ...changeWords(i18n, change, isOwn(change)),
              children: Change.guards.Remove(change)
                ? [
                    Check(html, {
                      hint: texts.text("remove.nameHint"),
                      isDisabled: isBusy,
                      isPicked: isBusy ? isTaking : model.removeName,
                      label: texts.text("remove.name"),
                      onPick: Message.ToggledName(),
                    }),
                  ]
                : undefined,
              i18n,
              isBusy,
              isOpen: isAsking,
              onConfirm: Message.ConfirmedChange(),
              onToggle: (isOpen) => Message.ToggledQuestion({ isOpen }),
              problem: Option.map(model.problem, (reason) =>
                texts.text(`problem.${reason}`)
              ).pipe(Option.getOrUndefined),
            });
          },
        })
      );
  },
});

/** Everyone who can sign in to the installation, with everything that an owner does with their accounts. `user` is the signed-in owner. */
export const UsersOverview = UsersOverviewNoDeps.pipe(
  Component.provide(ChangeUser.layer)
);
