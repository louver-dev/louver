import { UserIdSchema } from "@louver/contracts/user/user";
import type { UserId } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import {
  Answer,
  TabNews,
  hearNews,
  newTab,
} from "../../src/session/tab-session.ts";
import type { TabSessionSchema } from "../../src/session/tab-session.ts";
import { recordWorld } from "./record-world.ts";

const ann = UserIdSchema.make("ann");

const bob = UserIdSchema.make("bob");

interface World {
  readonly draft: Option.Option<UserId>;
  readonly isAway: boolean;
  readonly isConnected: boolean;
  readonly isRefused: boolean;
  readonly question: Option.Option<Option.Option<typeof Answer.Type>>;
  readonly session: Option.Option<UserId>;
  readonly tab: typeof TabSessionSchema.Type;
}

const hear = (world: World, news: typeof TabNews.Type) =>
  world.isAway
    ? world
    : Option.match(hearNews(world.tab, news), {
        onNone: () => world,
        onSome: (tab) =>
          ({
            ...world,
            draft: tab.stage === "changed" ? Option.none() : world.draft,
            question:
              tab.stage === "asking"
                ? Option.some(Option.none())
                : world.question,
            tab,
          }) satisfies World,
      });

const answerOf = ({ isConnected, session }: World) =>
  isConnected
    ? Option.match(session, {
        onNone: () => Answer.Nobody(),
        onSome: (userId) => Answer.Somebody({ userId }),
      })
    : Answer.Silence();

const loadPage = (world: World) =>
  hear(
    {
      ...world,
      draft: Option.none(),
      isRefused: false,
      question: Option.none(),
      tab: newTab,
    },
    TabNews.RefreshedUser({ answer: answerOf(world) })
  );

const begin = loadPage({
  draft: Option.none(),
  isAway: false,
  isConnected: true,
  isRefused: false,
  question: Option.none(),
  session: Option.some(ann),
  tab: newTab,
});

const shows = (stage: World["tab"]["stage"]) => (world: World) =>
  world.tab.stage === stage && !world.isAway;

const showsPerson = shows("signedIn");

const when =
  (isPossible: (world: World) => boolean, next: (world: World) => World) =>
  (world: World) =>
    isPossible(world) ? Option.some(next(world)) : Option.none();

const signIn = (person: UserId) =>
  when(
    ({ session }) => !Option.contains(session, person),
    (world) => ({ ...world, session: Option.some(person) })
  );

const leaveFor = (world: World) => ({ ...world, isAway: true });

const actions = {
  comeBack: when(
    ({ isAway }) => isAway,
    (world) =>
      hear({ ...world, isAway: false }, TabNews.ChangedPage({ isBack: true }))
  ),
  edit: when(
    (world) => showsPerson(world) && Option.isNone(world.draft),
    (world) => ({ ...world, draft: world.tab.userId })
  ),
  endSession: when(
    ({ session }) => Option.isSome(session),
    (world) => ({ ...world, session: Option.none() })
  ),
  findConnection: when(
    ({ isConnected }) => !isConnected,
    (world) => ({ ...world, isConnected: true })
  ),
  hearRefusal: when(
    ({ isRefused }) => isRefused,
    (world) => hear({ ...world, isRefused: false }, TabNews.RefusedRequest())
  ),
  hearReply: (world) =>
    world.question.pipe(
      Option.flatten,
      Option.map((answer) =>
        hear(
          { ...world, question: Option.none() },
          TabNews.CompletedAskUser({ answer })
        )
      )
    ),
  leave: when(
    ({ isAway, tab }) => !isAway && tab.stage !== "changed",
    leaveFor
  ),
  loadPage: when(
    ({ isConnected, session, tab }) =>
      tab.stage === "changed" && isConnected && Option.isSome(session),
    loadPage
  ),
  loseConnection: when(
    ({ isConnected }) => isConnected,
    (world) => ({ ...world, isConnected: false })
  ),
  moveOn: when(shows("over"), (world) =>
    hear(world, TabNews.ChangedPage({ isBack: false }))
  ),
  openSignIn: when(shows("over"), leaveFor),
  refresh: when(
    (world) =>
      world.isConnected && (showsPerson(world) || shows("silent")(world)),
    (world) => hear(world, TabNews.RefreshedUser({ answer: answerOf(world) }))
  ),
  reply: when(
    ({ question }) => Option.exists(question, Option.isNone),
    (world) => ({
      ...world,
      question: Option.some(Option.some(answerOf(world))),
    })
  ),
  request: when(
    (world) => showsPerson(world) && world.isConnected,
    (world) => ({
      ...world,
      isRefused:
        world.isRefused || !Equal.equals(world.session, world.tab.userId),
    })
  ),
  signInAnn: signIn(ann),
  signInBob: signIn(bob),
} satisfies Record<string, (world: World) => Option.Option<World>>;

const nameOf = (answer: typeof Answer.Type) =>
  Answer.guards.Somebody(answer) ? { Somebody: answer.userId } : answer._tag;

const observe = (world: World) => ({
  connected: world.isConnected,
  question: Option.match(world.question, {
    onNone: () => "Unasked",
    onSome: Option.match({
      onNone: () => "Asked",
      onSome: (answer) => ({ Answered: nameOf(answer) }),
    }),
  }),
  refused: world.isRefused,
  session: Option.getOrNull(world.session),
  tab: {
    away: world.isAway,
    draft: Option.getOrNull(world.draft),
    person: Option.getOrNull(world.tab.userId),
    stage: Str.capitalize(world.tab.stage),
  },
});

const record = recordWorld({
  args: ["ann", "bob"],
  actions,
  begin,
  observe,
});

/** Runs these steps in this order. */
export const recordSession = (...steps: readonly (keyof typeof actions)[]) =>
  record(steps, (name) => Option.some(name));

/** Runs a step for each of the `picks`, which picks from the steps that are possible then. */
export const recordAnySession = (picks: readonly number[]) =>
  record(picks, (pick, possible) => Arr.get(possible, pick % possible.length));

/** How a trace has to follow the model. */
export const likeTheTab = {
  maxStutters: 0,
  model: "tab",
  requireFields: Record.keys(observe(begin)),
};
