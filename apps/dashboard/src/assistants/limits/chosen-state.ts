import type { ProjectId } from "@louver/contracts/id";
import { mostFirst } from "@louver/contracts/list/projects/answer";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as HashMap from "effect/HashMap";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { CheckProjects } from "#dashboard/projects/queries/projects/check-projects.ts";
import {
  FindProjects,
  firstProjects,
  hasAllProjects,
} from "#dashboard/projects/queries/projects/find-projects.ts";

/** The first projects of the user, and how many there are. */
export type KnownProjects = Pick<
  Query.Success<typeof FindProjects>,
  "rows" | "total"
>;

/** What a form for limits knows about the projects of the user. */
export interface LimitsAnswers {
  /** The last answer about the chosen projects, or about the last part of them. It can be about an earlier choice, and older than it says. */
  readonly chosen: AsyncResult.AsyncResult<
    Pick<Query.Success<typeof CheckProjects>, "question" | "rows">,
    { readonly _tag: string }
  >;
  /** The answers about the projects that are chosen now, one for each part of them. There are none if the form does not have to ask. */
  readonly newest: readonly { readonly result: LimitsAnswers["chosen"] }[];
  /** The first projects, which every page has. */
  readonly projects: AsyncResult.AsyncResult<
    KnownProjects,
    { readonly _tag: string }
  >;
}

/** The projects that somebody chose in a form for limits. */
export interface LimitsChoice {
  readonly chosen: readonly ProjectId[];
  readonly hasAllProjects: boolean;
}

const chosenQuestions = (
  { chosen, hasAllProjects: isForAll }: LimitsChoice,
  projects: LimitsAnswers["projects"]
) => {
  const isNeeded =
    !isForAll &&
    projects.pipe(
      AsyncResult.value,
      Option.exists((known) => !hasAllProjects(known))
    );

  return isNeeded
    ? Arr.map(Arr.chunksOf(chosen, mostFirst), (first) => ({
        question: { first, query: "" },
        rows: first.length,
      }))
    : [];
};

/**
 * The queries of a form for limits. Up to ten projects, all pages have them anyway. With more, it also
 * asks which of the chosen ones the user can see now, because somebody can change that while the form
 * is open. One question has up to 200 projects, and more of them are asked about in parts. `choiceOf`
 * finds the choice, and nothing while the form is closed.
 *
 * It asks under two names, with one request: `chosen` keeps the last answer in sight while the next
 * one is on its way, but after a pause it can show an old one as if it were new, so only `newest`,
 * which forgets its answers in every pause, says whether the form can be sent.
 */
export const limitsQueries = <Model>(
  choiceOf: (model: Model) => Option.Option<LimitsChoice>
) => {
  const asked = ({
    model,
    queries,
  }: {
    readonly model: Model;
    readonly queries: Pick<LimitsAnswers, "projects">;
  }) =>
    Option.match(choiceOf(model), {
      onNone: () => [],
      onSome: (choice) => chosenQuestions(choice, queries.projects),
    });

  return {
    chosen: {
      args: Fn.flow(asked, Arr.last, Option.getOrUndefined),
      query: CheckProjects,
    },
    newest: { args: asked, queryMany: CheckProjects },
    projects: { args: () => firstProjects, query: FindProjects },
  };
};

const visibleIn = (
  about: readonly ProjectId[],
  rows: KnownProjects["rows"]
) => [
  ...Arr.map(about, (id) => [id, false] as const),
  ...Arr.map(rows, ({ id }) => [id, true] as const),
];

const visibleProjects = (
  { chosen: wanted }: LimitsChoice,
  { chosen, newest, projects }: LimitsAnswers
) =>
  HashMap.fromIterable(
    Arr.isReadonlyArrayEmpty(newest)
      ? projects.pipe(
          AsyncResult.value,
          Option.match({
            onNone: () => [],
            onSome: ({ rows }) => visibleIn(wanted, rows),
          })
        )
      : Arr.flatMap(
          Arr.getSomes([
            AsyncResult.value(chosen),
            ...Arr.map(newest, ({ result }) => AsyncResult.value(result)),
          ]),
          ({ question: { first = [] }, rows }) => visibleIn(first, rows)
        )
  );

const isRunning = ({ result }: LimitsAnswers["newest"][number]) =>
  result.waiting || !AsyncResult.isSuccess(result);

const answeredAt = ({ result }: LimitsAnswers["newest"][number]) =>
  AsyncResult.isSuccess(result) ? result.timestamp : 0;

/**
 * What a form for limits knows about the chosen projects.
 *
 * - `check`: tells a question to the server that is on its way from an earlier one. It is the time of the answer that the next one replaces, and 0 for the first one.
 * - `hasFailed`: the projects did not load, and the form says so. With `isWaiting` it asks again.
 * - `hidden`: how many of the chosen ones the user could not see in the last answer.
 * - `isBlocked`: the form cannot be sent before the projects load.
 * - `isCurrent`: the last answer is about these projects, and no newer one is on its way. Only then can the form be sent. With up to ten projects it asks no question of its own, so it can be sent while a newer list of the first projects loads.
 * - `isEnough`: the user can see one of them, or allows all projects.
 */
export const chosenState = (choice: LimitsChoice, answers: LimitsAnswers) => {
  const { newest, projects } = answers;
  const isLoaded = AsyncResult.isSuccess(projects);

  const hasFailed =
    AsyncResult.isFailure(projects) ||
    Arr.some(newest, ({ result }) => AsyncResult.isFailure(result));

  const visible = visibleProjects(choice, answers);

  const known = Arr.getSomes(
    Arr.map(choice.chosen, (id) => HashMap.get(visible, id))
  );

  const hidden = Arr.filter(known, (isVisible) => !isVisible);

  const running = Arr.filter(newest, (one) => isRunning(one));

  return {
    hasFailed,
    check: Arr.reduce(running, 0, (latest, one) =>
      Num.max(latest, answeredAt(one))
    ),
    hidden: choice.hasAllProjects ? 0 : hidden.length,
    isBlocked: !isLoaded || hasFailed,
    isCurrent: isLoaded && Arr.isReadonlyArrayEmpty(running),
    isEnough: choice.hasAllProjects || known.length > hidden.length,
    isWaiting:
      projects.waiting || Arr.some(newest, ({ result }) => result.waiting),
  };
};

/** What `chosenState` finds out. */
export type ChosenState = ReturnType<typeof chosenState>;
