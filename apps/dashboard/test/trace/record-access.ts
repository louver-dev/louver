import { ProjectSchema } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Random from "effect/Random";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import type * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { answered, lost, textOf } from "#test/setup/louver/server-mood.ts";

import { handServer } from "./hand-server.ts";
import { likeModel, recorderOf } from "./record-world.ts";

const { role } = HtmlLocator;

type Reading = "Sent" | { readonly Read: boolean };

interface Question {
  readonly outcome: Deferred.Deferred<Option.Option<boolean>>;
  readonly reading: Reading;
}

const projectsAsJson = Schema.encodeEffect(
  Schema.fromJsonString(Schema.Array(ProjectSchema))
);

const handProjects = Effect.gen(function* () {
  const question = yield* Ref.make(Option.none<Question>());
  const isHeld = yield* Ref.make(false);

  const ask = Effect.fnUntraced(function* (
    request: HttpClientRequest.HttpClientRequest
  ) {
    const outcome = yield* Deferred.make<Option.Option<boolean>>();

    yield* Ref.set(
      question,
      Option.some<Question>({ outcome, reading: "Sent" })
    );

    const isListed = yield* Deferred.await(outcome).pipe(
      Effect.ensuring(
        Ref.update(
          question,
          Option.filter((current) => current.outcome !== outcome)
        )
      )
    );

    return yield* Option.match(isListed, {
      onNone: () => lost(request),
      onSome: (hasKiosk) =>
        projectsAsJson(hasKiosk ? [kiosk] : []).pipe(
          Effect.map((value) =>
            answered(request, `{"_tag":"Success","value":${value}}`)
          ),
          Effect.orDie
        ),
    });
  });

  const client = HttpClient.HttpClient.pipe(
    Effect.map(
      HttpClient.transform((response, request) =>
        isHeld.pipe(
          Ref.get,
          Effect.flatMap((isOn) =>
            isOn && request.pipe(textOf, Str.includes('"projects.list"'))
              ? ask(request)
              : response
          )
        )
      )
    ),
    Layer.effect(HttpClient.HttpClient)
  );

  const end = (isListed: Option.Option<boolean>) =>
    Ref.get(question).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.flatMap(({ outcome }) => Deferred.succeed(outcome, isListed)),
      Effect.orDie
    );

  return {
    client,
    question,
    answer: (hasKiosk: boolean) => end(Option.some(hasKiosk)),
    hold: Ref.set(isHeld, true),
    lose: end(Option.none()),
    read: (hasKiosk: boolean) =>
      Ref.update(
        question,
        Option.map((known) => ({ ...known, reading: { Read: hasKiosk } }))
      ),
  };
});

const flagsTitle = "Flags · Louver";

const retry = role("button", { name: "Try again" });

const signs = {
  Failed: retry,
  Missing: role("heading", { name: "This page does not exist" }),
  Page: role("link", { name: /^Alpha 1 /u }),
} satisfies Record<string, Locator.Locator>;

const openWorld = Effect.fnUntraced(function* (
  server: Effect.Success<typeof handServer>,
  projects: Effect.Success<typeof handProjects>
) {
  const app = yield* openApp;
  const allowed = yield* Ref.make(true);
  const version = yield* Ref.make(1);

  const isThere = (sign: Locator.Locator) =>
    app.expect(sign).toExist().pipe(Effect.exit, Effect.map(Exit.isSuccess));

  const readView = Effect.gen(function* () {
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

    return {
      allowed: yield* Ref.get(allowed),
      check: yield* Ref.get(projects.question),
      connected: Option.exists(line, ({ isOpen }) => isOpen),
      hasLine: Option.isSome(line),
      request: Arr.last(requests),
      version: yield* Ref.get(version),
      view: yield* readView,
    };
  });

  const [first] = yield* Ref.get(server.requests);

  yield* Effect.orDie(
    Effect.fromNullishOr(first).pipe(
      Effect.flatMap((request) => server.answer(request, 1))
    )
  );

  yield* TestHost.settle;

  yield* server.connect;

  yield* server.send(1);

  yield* projects.hold;

  return { allowed, app, look, version };
});

type World = Effect.Success<ReturnType<typeof openWorld>>;

type View = Effect.Success<World["look"]>;

const when = <E>(
  isPossible: boolean,
  run: Effect.Effect<unknown, E, TestHost.TestHost>
) => (isPossible ? Option.some({ args: [], run }) : Option.none());

const isWaitingLine = ({ connected, hasLine, view }: View) =>
  view === "Page" && hasLine && !connected;

const stepsOf = (
  { allowed, app, version }: World,
  server: Effect.Success<typeof handServer>,
  projects: Effect.Success<typeof handProjects>
) => {
  const minute = TestClock.adjust("1 second").pipe(
    Effect.andThen(server.stayAlive),
    Effect.andThen(TestHost.settle),
    Effect.repeat({ times: 61 })
  );

  return {
    admit: (view: View) => when(!view.allowed, Ref.set(allowed, true)),
    answer: ({ request, version: newest }: View) =>
      request.pipe(
        Option.filter(({ reading }) => reading !== "Sent"),
        Option.filter(({ reading }) => reading !== "Refusal"),
        Option.map((open) => ({ args: [], run: server.answer(open, newest) }))
      ),
    answerProjects: ({ check }: View) =>
      Option.flatMap(check, ({ reading }) =>
        reading === "Sent"
          ? Option.none()
          : Option.some({ args: [], run: projects.answer(reading.Read) })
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
    loseProjects: ({ check }: View) =>
      when(Option.isSome(check), projects.lose),
    read: ({ allowed: isAllowed, request, version: newest }: View) =>
      request.pipe(
        Option.filter(({ reading }) => reading === "Sent"),
        Option.map((open) => ({
          args: [],
          run: server.read(open, isAllowed ? { Read: newest } : "Refusal"),
        }))
      ),
    readProjects: ({ allowed: isAllowed, check }: View) =>
      when(
        Option.exists(check, ({ reading }) => reading === "Sent"),
        projects.read(isAllowed)
      ),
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
        Effect.andThen(app.click(retry), TestClock.adjust("1 second"))
      ),
    revoke: (view: View) => when(view.allowed, Ref.set(allowed, false)),
    waitAMinute: ({ check, request }: View) =>
      when(Option.isNone(check) && Option.isNone(request), minute),
  };
};

const readingOf = (request: View["request"]) =>
  Option.match(request, {
    onNone: () => "Idle",
    onSome: ({ reading }) =>
      reading === "Sent" ? reading : { Read: reading !== "Refusal" },
  });

const observe = ({ allowed, check, connected, request, view }: View) => ({
  allowed,
  view,
  check: Option.match(check, {
    onNone: () => "Idle",
    onSome: ({ reading }) => reading,
  }),
  line: connected,
  request: readingOf(request),
});

const record = <A, E, R>(
  steps: readonly unknown[],
  run: (
    recorder: Effect.Success<ReturnType<typeof openRecorder>>
  ) => Effect.Effect<A, E, R>
) =>
  Effect.gen(function* () {
    const server = yield* handServer;
    const projects = yield* handProjects;

    return yield* openRecorder(server, projects).pipe(
      Effect.flatMap(run),
      Effect.provide(
        projects.client.pipe(
          Layer.provideMerge(server.client),
          Layer.provideMerge(
            browserAt("/projects/kiosk/flags?query=alpha", {
              answers: server.answers,
              isSignedIn: true,
            })
          )
        )
      )
    );
  }).pipe(
    Effect.scoped,
    Random.withSeed(Arr.join(Arr.map(steps, String), " "))
  );

const openRecorder = Effect.fnUntraced(function* (
  server: Effect.Success<typeof handServer>,
  projects: Effect.Success<typeof handProjects>
) {
  const world = yield* openWorld(server, projects);

  return yield* recorderOf({
    observe,
    look: world.look,
    steps: stepsOf(world, server, projects),
  });
});

/** Runs these steps on the page of a project that the server refuses, in this order. */
export const recordAccess = (...steps: readonly string[]) =>
  record(steps, ({ recordSteps }) => recordSteps(steps));

/** Runs a step on that page for each of the `picks`, which picks from the steps that are possible then. The same picks always give the same recording. */
export const recordAnyAccess = (picks: readonly number[]) =>
  record(picks, ({ recordAny }) => recordAny(picks));

/** How a trace has to follow the model. */
export const likeTheAccess = likeModel("refused_projects", [
  "allowed",
  "check",
  "line",
  "request",
  "view",
]);
