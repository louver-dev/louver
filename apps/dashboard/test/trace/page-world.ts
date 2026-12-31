import * as Arr from "effect/Array";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { firstRows } from "#dashboard/projects/queries/paged-list.ts";
import { openApp } from "#test/setup/browser.ts";

import type { OpenRequest, handServer } from "./hand-server.ts";

/** The first flags named Alpha, the flag named Beta, and all flags named Alpha. */
export const questions = ["first", "second", "third"] as const;

export type QuestionName = (typeof questions)[number];

/** What happened to the project, the server and the page until now. */
export interface Happened {
  readonly answeredAt: Readonly<Partial<Record<QuestionName, number>>>;
  readonly away: boolean;
  readonly ends: Readonly<Partial<Record<QuestionName, "answered" | "failed">>>;
  readonly newest: Option.Option<number>;
  readonly question: QuestionName;
  readonly version: number;
  readonly wantsAll: boolean;
}

const begin: Happened = {
  answeredAt: {},
  away: false,
  ends: {},
  newest: Option.none(),
  question: "first",
  version: 1,
  wantsAll: false,
};

/** The button that loads all flags named Alpha. */
export const showMore = "Show more flags";

/** The button on the page that has nothing to show. */
export const retry = HtmlLocator.role("button", { name: "Try again" });

const nameOf = ({ question: { query, rows } }: OpenRequest) => {
  if (query === "beta") {
    return "second";
  }

  return rows > firstRows ? "third" : "first";
};

const alphaIn = (text: string) =>
  Str.includes(showMore)(text) ? "first" : "third";

const answerIn = (text: string) =>
  Str.match(/(?<name>Alpha|Beta)[ \d]* in version (?<version>\d+)/u)(text).pipe(
    Option.map(([, name, version]) => ({
      question: name === "Beta" ? "second" : alphaIn(text),
      version: Number(version),
    }))
  );

/** The dashboard in a browser that gets its answers from `server`. `look` gives what the person sees, what is on its way, and what happened. */
export const openPage = Effect.fnUntraced(function* (
  server: Effect.Success<typeof handServer>
) {
  const app = yield* openApp;
  const happened = yield* Ref.make(begin);

  const look = Effect.gen(function* () {
    yield* TestHost.settle;

    const line = yield* Ref.get(server.line);
    const now = yield* Clock.currentTimeMillis;
    const known = yield* Ref.get(happened);
    const open = yield* Ref.get(server.requests);

    const canRetry = yield* app
      .expect(retry)
      .toHaveAttribute("aria-disabled", false)
      .pipe(Effect.exit, Effect.map(Exit.isSuccess));

    const requests = Arr.map(open, (request) => ({
      ...request,
      name: nameOf(request) satisfies QuestionName,
    }));

    return {
      ...known,
      canRetry,
      connected: Option.exists(line, ({ isOpen }) => isOpen),
      hasFailed:
        known.ends[known.question] === "failed" &&
        !Arr.some(requests, ({ name }) => name === known.question),
      hasLine: Option.isSome(line),
      now,
      requests,
      shown: answerIn(app.root.text()),
    };
  });

  return {
    app,
    look,
    note: (news: Partial<Happened>) =>
      Ref.update(happened, (known) => ({ ...known, ...news })),
    waitUntil: (
      isReady: (view: Effect.Success<typeof look>) => boolean,
      seconds: number
    ) =>
      TestClock.adjust("1 second").pipe(
        Effect.andThen(server.stayAlive),
        Effect.andThen(look),
        Effect.repeat({ times: seconds, until: isReady })
      ),
  };
});

export type Page = Effect.Success<ReturnType<typeof openPage>>;

export type View = Effect.Success<Page["look"]>;
