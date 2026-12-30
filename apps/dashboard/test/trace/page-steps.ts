import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import { AppRoute } from "#dashboard/routes.ts";
import { kiosk } from "#test/setup/kiosk.ts";

import type { handServer } from "./hand-server.ts";
import { questions, retry, showMore } from "./page-world.ts";
import type { Page, QuestionName, View } from "./page-world.ts";
import type { NextStep } from "./record-world.ts";

type Failure =
  | Effect.Error<ReturnType<Page["app"]["click"]>>
  | Effect.Error<typeof TestHost.settle>;

type Run = Effect.Effect<unknown, Failure, TestHost.TestHost>;

type Step = NextStep<Failure, TestHost.TestHost>;

const minute = 60_000;

const longestTrace = 180_000;

const isExpired = ({ answeredAt, now }: View, question: QuestionName) =>
  now - (answeredAt[question] ?? now) >= minute;

const isQuiet = ({ now, requests }: View) =>
  now < longestTrace && Arr.isReadonlyArrayEmpty(requests);

const longestWait = 45;

const lastVersion = 3;

const canWait = (view: View) => isQuiet(view) && !view.hasFailed;

const requestOf = ({ requests }: View, question: QuestionName) =>
  Arr.findLast(requests, ({ name }) => name === question);

const when = (isPossible: boolean, run: Run, args: Step["args"] = []) =>
  isPossible ? Option.some<Step>({ args, run }) : Option.none();

/** Everything that can happen to the page. A step gives nothing if it cannot happen in this `view`, and else its arguments and what to `run`. Time passes only while no request is open, so that none gets lost by itself. */
export const pageSteps = Effect.fnUntraced(function* (
  { app, note, waitUntil }: Page,
  server: Effect.Success<typeof handServer>
) {
  const router = yield* Router.Router;

  const goTo = (query: string) =>
    router.push(
      AppRoute.Flags({ params: { projectKey: kiosk.key }, search: { query } })
    );

  const about = (question: QuestionName) => {
    const args = [question];

    const noteEnd = (view: View, end: "answered" | "failed") =>
      note({ ends: { ...view.ends, [question]: end } });

    return {
      [`answer ${question}`]: (view: View) =>
        requestOf(view, question).pipe(
          Option.flatMap((request) =>
            Predicate.isObject(request.reading)
              ? Option.some({
                  args,
                  run: Effect.andThen(
                    server.answer(request, request.reading.Read),
                    note({
                      answeredAt: { ...view.answeredAt, [question]: view.now },
                    })
                  ).pipe(Effect.andThen(noteEnd(view, "answered"))),
                })
              : Option.none()
          )
        ),
      [`fail ${question}`]: (view: View) =>
        requestOf(view, question).pipe(
          Option.map((request) => ({
            args,
            run: Effect.andThen(server.fail(request), noteEnd(view, "failed")),
          }))
        ),
      [`read ${question}`]: (view: View) =>
        requestOf(view, question).pipe(
          Option.filter(({ reading }) => reading === "Sent"),
          Option.map((request) => ({
            args,
            run: server.read(request, { Read: view.version }),
          }))
        ),
    };
  };

  const pick =
    (question: QuestionName, go: (view: View) => Option.Option<Run>) =>
    (view: View) =>
      go(view).pipe(
        Option.filter(() => view.question !== question),
        Option.map((going) => ({
          args: [question, isExpired(view, question)],
          run: Effect.andThen(note({ question }), going),
        }))
      );

  const hear = (version: number) => (view: View) =>
    when(
      view.connected &&
        Arr.contains(Arr.range(1, view.version), version) &&
        !Option.contains(view.newest, version),
      Effect.andThen(
        server.send(version),
        note({ newest: Option.some(version) })
      ),
      [version]
    );

  const waitForLine = waitUntil(({ hasLine }) => hasLine, longestWait);

  const connect = (view: View) =>
    when(
      !view.away && !view.connected && (view.hasLine || canWait(view)),
      Effect.andThen(
        Effect.when(waitForLine, Effect.succeed(!view.hasLine)),
        server.connect
      )
    );

  const pickThird = (view: View) => {
    if (view.question === "second") {
      return Option.liftPredicate(goTo("alpha"), () => view.wantsAll);
    }

    return view.shown.pipe(
      Option.filter(({ question }) => question === "first"),
      Option.as(
        Effect.andThen(
          app.click(HtmlLocator.role("button", { name: showMore })),
          note({ wantsAll: true })
        )
      )
    );
  };

  return {
    ...about("first"),
    ...about("second"),
    ...about("third"),
    connect,
    comeBack: (view: View) =>
      when(
        view.away,
        Effect.andThen(TestHost.setVisible(true), note({ away: false })),
        [Arr.filter(questions, (question) => isExpired(view, question))]
      ),
    disconnect: (view: View) => when(view.connected, server.disconnect),
    "hear 1": hear(1),
    "hear 2": hear(2),
    "hear 3": hear(3),
    leave: (view: View) =>
      when(
        !view.away,
        Effect.andThen(TestHost.setVisible(false), note({ away: true }))
      ),
    "pick first": pick("first", (view) =>
      view.wantsAll ? Option.none() : Option.some(goTo("alpha"))
    ),
    "pick second": pick("second", () => Option.some(goTo("beta"))),
    "pick third": pick("third", pickThird),
    retry: (view: View) =>
      when(
        view.canRetry && !view.away,
        Effect.andThen(app.click(retry), note({ newest: Option.none() }))
      ),
    save: (view: View) =>
      when(view.version < lastVersion, note({ version: view.version + 1 })),
    tryAgain: (view: View) =>
      when(
        view.hasFailed && !view.away && isQuiet(view),
        waitUntil(
          ({ requests }) => Arr.isReadonlyArrayNonEmpty(requests),
          longestWait
        )
      ),
  } satisfies Record<string, (view: View) => Option.Option<Step>>;
});
