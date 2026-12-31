import type { ProjectId } from "@louver/contracts/id";
import type { ListQuestionSchema } from "@louver/contracts/list/question";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import {
  guardedPage,
  nextAttempt,
} from "#dashboard/components/page-state/guarded-page.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { NoEnvironment } from "#dashboard/flags/components/no-environment.ts";
import { CheckedDrafts } from "#dashboard/flags/drafts/checked-drafts.ts";
import { InEnvironment } from "#dashboard/projects/components/in-environment.ts";
import { KeptList } from "#dashboard/projects/components/kept-list.ts";
import type {
  KeptAnswer,
  RowKind,
} from "#dashboard/projects/components/kept-list.ts";
import type { LinkSearchSchema } from "#dashboard/projects/environment-at.ts";
import { shownPlace } from "#dashboard/projects/environment-at.ts";
import { pagedList } from "#dashboard/projects/queries/paged-list.ts";
import type { AnswerSchema } from "#dashboard/projects/queries/paged-list.ts";
import { RefreshEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const Events = UiSchema.TaggedEnum({ LoadedList: {} });

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  CrashedPage: { key: Schema.String },
  FoundOtherEnvironments: {},
  FoundOutdated: {},
  WaitedLong: {},
  PressedRetry: {},
  WantedMore: {},
});

interface ListAnswer<Question> extends KeptAnswer {
  readonly asked: number;
  readonly question: Question;
}

interface ListProps<Route, Answer> {
  readonly answer: typeof AnswerSchema.Type;
  /** The environment that the rows are from. Until the rows of another one are there, it is not the one of the address. */
  readonly environment: typeof EnvironmentSchema.Type;
  readonly environments: readonly (typeof EnvironmentSchema.Type)[];
  /** What the address of a link in a row says about its environment. */
  readonly linkSearch: typeof LinkSearchSchema.Type;
  readonly now: Date;
  readonly page: Answer | undefined;
  readonly route: Route;
}

/**
 * The page of a list that belongs to a project and shows one environment, such as the flags. What a
 * person searches for is in the address, and the server answers it with the first rows.
 *
 * `LoadedList` says that the page has the first rows, or an error to show. Back to the list finds the
 * same place, also when the rows have to load again. If they do not load, a retry still finds what
 * was open and the number of rows, but starts at the top. When a search does not get through, the rows
 * from before stay.
 */
export const listPage = <
  Self,
  Name extends string,
  Question extends typeof ListQuestionSchema.Type,
  ArgsText,
  Answer extends ListAnswer<Question>,
  AnswerText,
  Failure extends { readonly _tag: string },
  FailureText,
  Route extends {
    readonly search: typeof LinkSearchSchema.Type & { readonly query: string };
  },
  R,
  R2,
>(options: {
  /** What else a new version of the project can change on the page. */
  readonly alsoStale: readonly Query.Target[];
  /** The button for a new thing. Its place on the page is up to `list`. */
  readonly create: Component.Mountable<
    {
      readonly projectId: ProjectId;
      readonly route: Route;
      readonly user: typeof UserSchema.Type;
    },
    never,
    R
  >;
  /** The address of the same list in another environment. */
  readonly hrefOf: (
    route: Route,
    env: (typeof EnvironmentSchema.Type)["key"]
  ) => string;
  /** What a row is. */
  readonly kind: RowKind;
  /** Draws the rows of `props.page`. Without a `page` it shows nothing, and keeps what the person had open until there is one. */
  readonly list: <M>(
    html: Html.H<M>,
    options: {
      /** The person came near the end of the rows. */
      readonly onEmit: { readonly WantedMore: () => M };
      readonly props: ListProps<Route, Answer>;
      readonly slots: { readonly create: View.Child<M, R> };
    }
  ) => View.Child<M, R2>;
  readonly name: string;
  readonly query: Query.Service<
    Self,
    Name,
    Schema.Codec<
      { readonly question: Question; readonly rows: number },
      ArgsText
    >,
    Schema.Codec<Answer, AnswerText>,
    Schema.Codec<Failure, FailureText>
  >;
  /** What the page has to ask the server for its address. `question` is what every list asks, with the search of the address. */
  readonly questionOf: (
    route: Route,
    question: typeof ListQuestionSchema.Type
  ) => Question;
  readonly route: Schema.Codec<Route, unknown>;
  /** The `title`, and the `lead` of the page in a project without an environment. */
  readonly texts: (i18n: Translator) => {
    readonly lead: string;
    readonly title: string;
  };
}) => {
  const { alsoStale, create, hrefOf, kind, list, query, questionOf, texts } =
    options;

  const paged = pagedList({ alsoStale, query, questionOf });

  const Definition = Html.component({
    children: ({ props: { project, route, user } }) => ({
      create: Component.child(create, {
        props: { projectId: project.id, route, user },
      }),
    }),
    events: Events,
    message: Message,
    model: Schema.Struct({
      ...paged.model,
      attempt: Schema.Natural,
      crashedKey: Schema.String,
    }),
    name: options.name,
    props: Schema.Struct({
      project: ProjectSchema,
      route: options.route,
      user: UserSchema,
    }),
    queries: paged.queries(() => Message.ArrivedAnswer()),
    reads: { i18n: Texts },
    restore: (model) => paged.restore(model),
  });

  return Definition.make({
    head: ({ reads: { i18n } }) => [Head.title(texts(i18n).title)],
    init: () => ({ ...paged.init, attempt: 0, crashedKey: "" }),
    subscriptions: (page) => [paged.isReturning(page) && Router.unsettled],
    update: {
      ArrivedAnswer: (state) => {
        const next = state.evolve(paged.heard(state));

        return paged.read(state).status === "loading"
          ? next
          : next.emit(Events.LoadedList());
      },
      CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
      FoundOtherEnvironments: (state) => state.run(RefreshEnvironments.make()),
      FoundOutdated: (state) => state.run(paged.refresh()),
      PressedRetry: (state) =>
        state
          .evolve({ attempt: nextAttempt(state.model) })
          .run(paged.retry(state)),
      WaitedLong: (state) => state.run(paged.repeat(state)),
      WantedMore: (state) => state.evolve(paged.more(state)),
    },
    view: (html, { attempt, crashedKey }) => {
      const { i18n } = html.reads;
      const { project, route } = html.props;
      const loaded = html.queries;
      const shown = paged.read(html);

      const key = `${attempt}`;
      const hasCrashed = key === crashedKey;

      const button = html.children.create();
      const onEmit = { WantedMore: () => Message.WantedMore() };

      const content = Option.all({
        environments: AsyncResult.value(loaded.environments),
        now: AsyncResult.value(loaded.now),
      }).pipe(
        Option.map(({ environments, now }) =>
          InEnvironment(html, {
            environments,
            env: route.search.env,
            hrefOf: (env) => hrefOf(route, env),
            none: () => NoEnvironment(html, { ...texts(i18n), i18n, project }),
            page: (current) => {
              const { environment, linkSearch } = shownPlace(
                shown.page?.question.environmentId,
                { current, environments, search: route.search }
              );

              return guardedPage(
                html,
                list(html, {
                  onEmit,
                  props: {
                    environment,
                    environments,
                    linkSearch,
                    now,
                    route,
                    answer: shown.answer,
                    page: shown.page,
                  },
                  slots: { create: button },
                }),
                { hasCrashed, key, onCrash: Message.CrashedPage({ key }) }
              );
            },
          })
        ),
        Option.getOrUndefined
      );

      return PageState(html, {
        onEmit: { Retried: () => Message.PressedRetry() },
        props: {
          size: "page",
          status: hasCrashed ? "unknown" : shown.status,
        },
        slots: {
          page: [
            content,
            ...KeptList(html, {
              i18n,
              kind,
              loaded,
              shown,
              onFailed: Message.WaitedLong(),
              onOtherEnvironments: Message.FoundOtherEnvironments(),
              onOutdated: Message.FoundOutdated(),
              projectId: project.id,
            }),
            CheckedDrafts(html, {
              projectId: project.id,
              version: loaded.version,
            }),
          ],
        },
      });
    },
  });
};
