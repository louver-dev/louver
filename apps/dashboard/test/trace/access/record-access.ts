import * as Arr from "effect/Array";
import * as Bool from "effect/Boolean";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import type * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { comeBack, openApp } from "#test/setup/browser.ts";
import { projectField } from "#test/setup/pages/project-list.ts";
import type { handServer } from "#test/trace/hand-server.ts";
import { recordList } from "#test/trace/record-list.ts";
import { likeModel, recorderOf } from "#test/trace/record-world.ts";

import { handProjects } from "./hand-projects.ts";
import { addresses, goOn, placeSteps, when } from "./place-steps.ts";
import type { Place, SeenPlace } from "./place-steps.ts";

const { role } = HtmlLocator;

const flagsTitle = "Flags · Louver";

const signs = {
  Failed: role("button", { name: "Try again" }),
  Missing: role("heading", { name: "This page does not exist" }),
  Page: role("link", { name: /^Alpha 1 /u }),
} satisfies Record<string, Locator.Locator>;

const openWorld = Effect.fnUntraced(function* (
  server: Effect.Success<typeof handServer>,
  projects: Effect.Success<typeof handProjects>,
  start: Place
) {
  const app = yield* openApp;
  const allowed = yield* Ref.make(true);
  const isFar = yield* Ref.make(false);
  const isOld = yield* Ref.make(false);
  const places = yield* Ref.make(Arr.of<Place>(start));
  const version = yield* Ref.make(1);

  const isThere = (sign: Locator.Locator) =>
    app.expect(sign).toExist().pipe(Effect.exit, Effect.map(Exit.isSuccess));

  const readView = Effect.gen(function* () {
    const [place] = yield* Ref.get(places);

    if (place !== "Inside") {
      return "Elsewhere";
    }

    if (yield* isThere(signs.Missing)) {
      return "Missing";
    }

    if (app.root.head().title === flagsTitle || (yield* isThere(signs.Page))) {
      return "Page";
    }

    const canRetry = yield* app
      .expect(signs.Failed)
      .toHaveAttribute("aria-disabled", false)
      .pipe(Effect.exit, Effect.map(Exit.isSuccess));

    return canRetry ? "Failed" : "Waiting";
  });

  const look = Effect.gen(function* () {
    yield* TestHost.settle;

    const line = yield* Ref.get(server.line);
    const requests = yield* Ref.get(server.requests);

    const place = {
      allowed: yield* Ref.get(allowed),
      hasMenu: yield* isThere(projectField),
      places: yield* Ref.get(places),
      view: yield* readView,
    } satisfies SeenPlace;

    return {
      ...place,
      connected: Option.exists(line, ({ isOpen }) => isOpen),
      first: yield* Ref.get(projects.first.question),
      hasLine: Option.isSome(line),
      isFar: yield* Ref.get(isFar),
      isOld: yield* Ref.get(isOld),
      key: yield* Ref.get(projects.key.question),
      request: Arr.last(requests),
      version: yield* Ref.get(version),
    };
  });

  const requests = yield* Ref.get(server.requests);

  yield* Effect.forEach(
    Arr.take(requests, 1),
    (request) => server.answer(request, 1),
    { concurrency: 1, discard: true }
  );

  yield* TestHost.settle;

  yield* server.connect;

  yield* server.send(1);

  yield* projects.hold;

  return { allowed, app, isFar, isOld, look, places, version };
});

type World = Effect.Success<ReturnType<typeof openWorld>>;

type View = Effect.Success<World["look"]>;

const isWaitingLine = ({ connected, hasLine, view }: View) =>
  view === "Page" && hasLine && !connected;

const isAsking = ({ first, key }: View) =>
  Option.isSome(first) || Option.isSome(key);

const partOf = ({ allowed, isFar }: View) => {
  if (isFar) {
    return "CannotSay";
  }

  return allowed ? "Has" : "Lacks";
};

type Held = Option.Option<{ readonly reading: Option.Option<unknown> }>;

const isRead = (question: Held) =>
  Option.exists(question, ({ reading }) => Option.isSome(reading));

const isUnread = (question: Held) =>
  Option.exists(question, ({ reading }) => Option.isNone(reading));

const stepsOf = (
  { allowed, app, isFar, isOld, places, version }: World,
  server: Effect.Success<typeof handServer>,
  projects: Effect.Success<typeof handProjects>
) => {
  const minute = TestClock.adjust("1 second").pipe(
    Effect.andThen(server.stayAlive),
    Effect.andThen(TestHost.settle),
    Effect.repeat({ times: 61 })
  );

  return {
    ...placeSteps({ allowed, app, isOld, places }),
    admit: (view: View) => when(!view.allowed, Ref.set(allowed, true)),
    answer: ({ request, version: newest }: View) =>
      request.pipe(
        Option.filter(({ reading }) => reading !== "Sent"),
        Option.filter(({ reading }) => reading !== "Refusal"),
        Option.map((open) => ({ args: [], run: server.answer(open, newest) }))
      ),
    answerKey: ({ key }: View) =>
      when(
        isRead(key),
        Effect.andThen(Ref.set(isOld, false), projects.key.answer)
      ),
    answerProjects: ({ first }: View) =>
      when(
        isRead(first),
        goOn(
          places,
          Effect.andThen(Ref.set(isOld, false), projects.first.answer)
        )
      ),
    askForProjects: (view: View) =>
      when(
        (view.view === "Page" || view.view === "Missing") &&
          view.isOld &&
          !isAsking(view),
        isOld.pipe(Ref.set(false), Effect.andThen(comeBack))
      ),
    askForPage: (view: View) =>
      when(
        view.connected && view.view === "Page" && Option.isNone(view.request),
        Effect.andThen(
          Ref.set(version, view.version + 1),
          server.send(view.version + 1)
        )
      ),
    connect: (view: View) =>
      when(isWaitingLine(view) && view.allowed, server.connect),
    disconnect: (view: View) => when(view.connected, server.disconnect),
    loseKey: ({ key }: View) => when(Option.isSome(key), projects.key.lose),
    loseProjects: ({ first }: View) =>
      when(Option.isSome(first), goOn(places, projects.first.lose)),
    move: () => when(true, Ref.update(isFar, Bool.not)),
    read: ({ allowed: isAllowed, request, version: newest }: View) =>
      request.pipe(
        Option.filter(({ reading }) => reading === "Sent"),
        Option.map((open) => ({
          args: [],
          run: server.read(open, isAllowed ? { Read: newest } : "Refusal"),
        }))
      ),
    readKey: (view: View) =>
      when(isUnread(view.key), projects.key.read(view.allowed)),
    readProjects: (view: View) =>
      when(isUnread(view.first), projects.first.read(partOf(view))),
    refuse: ({ request }: View) =>
      request.pipe(
        Option.filter(({ reading }) => reading === "Refusal"),
        Option.map((open) => ({ args: [], run: server.refuse(open) }))
      ),
    refuseNewLine: (view: View) =>
      when(isWaitingLine(view) && !view.allowed, server.refuseLine),
    refuseOpenLine: (view: View) =>
      when(view.connected && !view.allowed, server.refuseLine),
    retry: ({ view }: View) =>
      when(
        view === "Failed",
        Effect.andThen(app.click(signs.Failed), TestClock.adjust("1 second"))
      ),
    revoke: (view: View) => when(view.allowed, Ref.set(allowed, false)),
    waitAMinute: (view: View) =>
      when(
        !isAsking(view) &&
          Option.isNone(view.request) &&
          !(view.isOld && view.places[0] === "Away"),
        Effect.andThen(minute, Ref.set(isOld, true))
      ),
  };
};

const readingOf = (request: View["request"]) =>
  Option.match(request, {
    onNone: () => "Idle",
    onSome: ({ reading }) =>
      reading === "Sent" ? reading : { Read: reading !== "Refusal" },
  });

const keyOf = Option.match({
  onNone: () => "Idle",
  onSome: ({ reading }: { readonly reading: Option.Option<boolean> }) =>
    Option.match(reading, {
      onNone: () => "Sent",
      onSome: (isListed) => ({ Read: isListed }),
    }),
});

const observe = (view: View) => ({
  allowed: view.allowed,
  is_far: view.isFar,
  tab: {
    line: view.connected,
    place: view.places[0],
    questions: {
      first: Option.match(view.first, {
        onNone: () => "NotAsked",
        onSome: ({ reading }) =>
          Option.match(reading, {
            onNone: () => "Asked",
            onSome: (part) => ({ Found: part }),
          }),
      }),
      key: keyOf(view.key),
    },
    request: readingOf(view.request),
    view: view.view,
  },
});

/** Records what happens to the page of a project that the server refuses, also while the person goes to other pages and returns. The person begins at the page of this project, or at another place. */
export const accessRecorder = (start: "Inside" | "Other") =>
  recordList(
    addresses[start],
    Effect.fnUntraced(function* (server) {
      const projects = yield* handProjects;

      return yield* openWorld(server, projects, start).pipe(
        Effect.flatMap((world) =>
          recorderOf({
            observe,
            look: world.look,
            steps: stepsOf(world, server, projects),
          })
        ),
        Effect.map(({ recordAny, recordSteps }) => ({
          recordAny: (picks: readonly number[]) =>
            Effect.ensuring(recordAny(picks), projects.release),
          recordSteps: (steps: readonly string[]) =>
            Effect.ensuring(recordSteps(steps), projects.release),
        })),
        Effect.provide(projects.client)
      );
    })
  );

/** How a trace has to follow the model. */
export const likeTheAccess = likeModel("refused_projects", [
  "allowed",
  "is_far",
  "tab.line",
  "tab.place",
  "tab.questions",
  "tab.request",
  "tab.view",
]);
