import { FlagPageSchema } from "@louver/contracts/flag/list/answer";
import { pageOf } from "@louver/contracts/flag/list/page";
import type { FlagQuestion } from "@louver/contracts/flag/list/question";
import { SamePageSchema } from "@louver/contracts/list/answer";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import { ProjectNotFound } from "@louver/contracts/project/project";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { firstRows } from "#dashboard/projects/queries/paged/rows.ts";
import { kiosk, production } from "#test/setup/kiosk.ts";
import type { ListStart } from "#test/setup/louver/flags.ts";
import { textOf } from "#test/setup/louver/server-mood.ts";

/** What the server does with the calls of the page. */
export type Answers = NonNullable<ListStart["answers"]>;

/** What a request for a page asks. */
export type Question = FlagQuestion & { readonly rows: number };

/** A request for a page that has no answer yet. */
export interface OpenRequest {
  readonly known: string | undefined;
  readonly outcome: Deferred.Deferred<
    Effect.Success<ReturnType<Answers["page"]>>,
    ProjectNotFound
  >;
  readonly question: Question;
  /** The version that the server has read, or that it refuses the project. */
  readonly reading: "Refusal" | "Sent" | { readonly Read: number };
}

interface Line {
  readonly isOpen: boolean;
  readonly news: Queue.Queue<typeof ProjectNewsSchema.Type, ProjectNotFound>;
}

const { ProjectChanged, SignOfLife } = ProjectNewsSchema.cases;

const signOfLife = SignOfLife.make({});

const refusal = new ProjectNotFound({ projectId: kiosk.id });

const names = [
  ...Arr.makeBy(firstRows + 1, (index) => `Alpha ${index + 1}`),
  "Beta",
];

const flagsIn = (version: number) =>
  Arr.map(names, (name, index) =>
    flagOf(index + 1, {
      environments: [serves({ environmentId: production.id })],
      name: NameSchema.make(`${name} in version ${version}`),
    })
  );

const isFor = ({ environmentId, query, rows }: Question) => {
  const parts = [`"${environmentId}"`, `"query":"${query}"`, `"rows":${rows}`];

  return (text: string) => Arr.every(parts, (part) => Str.includes(part)(text));
};

const isOtherLine = (request: HttpClientRequest.HttpClientRequest) =>
  Str.includes("/live")(request.url) &&
  !request.pipe(textOf, Str.includes(kiosk.id));

/**
 * A server that answers nothing by itself, for a project with 51 flags named Alpha and one named
 * Beta. Each name says which version of the project it is from. `requests` has the requests for a
 * page that the browser still waits for, and `line` its live connection. The browser needs `client`
 * for that, because a request that it stops ends without a word to the server.
 */
export const handServer = Effect.gen(function* () {
  const line = yield* Ref.make(Option.none<Line>());
  const requests = yield* Ref.make(Arr.empty<OpenRequest>());

  const page: Answers["page"] = Effect.fnUntraced(function* ({
    known,
    ...question
  }) {
    const outcome = yield* Deferred.make<
      Effect.Success<ReturnType<Answers["page"]>>,
      ProjectNotFound
    >();

    yield* Ref.update(
      requests,
      Arr.append<OpenRequest>({
        known,
        outcome,
        question,
        reading: "Sent",
      })
    );

    return yield* Deferred.await(outcome);
  });

  const version = Queue.unbounded<
    typeof ProjectNewsSchema.Type,
    ProjectNotFound
  >().pipe(
    Effect.tap((news) =>
      Ref.set(line, Option.some<Line>({ isOpen: false, news }))
    ),
    Effect.map(Stream.fromQueue),
    Stream.unwrap
  );

  const ended = (request: HttpClientRequest.HttpClientRequest) =>
    Str.includes("/live")(request.url)
      ? Ref.set(line, Option.none())
      : Ref.update(
          requests,
          Arr.filter(({ question }) => !request.pipe(textOf, isFor(question)))
        );

  const client = HttpClient.HttpClient.pipe(
    Effect.map(
      HttpClient.transform((response, request) =>
        (isOtherLine(request) ? Effect.never : response).pipe(
          Effect.map((answer) =>
            Object.defineProperty(answer, "stream", {
              configurable: true,
              value: Stream.ensuring(answer.stream, ended(request)),
            })
          ),
          Effect.onError(() => ended(request))
        )
      )
    ),
    Layer.effect(HttpClient.HttpClient)
  );

  const onLine = <A>(run: (news: Line["news"]) => Effect.Effect<A>) =>
    Ref.get(line).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.void,
          onSome: ({ news }) => Effect.asVoid(run(news)),
        })
      )
    );

  const sendLife = onLine((news) => Queue.offer(news, signOfLife));

  return {
    client,
    line,
    requests,
    answer: ({ known, outcome, question }: OpenRequest, read: number) => {
      const digest = `${question.query} ${question.rows} ${read}`;
      const project = { items: flagsIn(read), names: new Map() };

      const answer = {
        ...pageOf(project, question),
        digest,
        version: `${read}`,
      };

      return Deferred.succeed(
        outcome,
        digest === known
          ? SamePageSchema.make(answer)
          : FlagPageSchema.make(answer)
      );
    },
    answers: { page, version },
    connect: Ref.update(line, Option.map(Struct.assign({ isOpen: true }))).pipe(
      Effect.andThen(sendLife)
    ),
    disconnect: onLine((news) => Queue.failCause(news, Cause.die("lost"))),
    fail: ({ outcome }: OpenRequest) => Deferred.die(outcome, "lost"),
    read: ({ outcome }: OpenRequest, reading: OpenRequest["reading"]) =>
      Ref.update(
        requests,
        Arr.map((request) =>
          request.outcome === outcome
            ? Struct.assign(request, { reading })
            : request
        )
      ),
    stayAlive: Effect.when(
      sendLife,
      Effect.map(
        Ref.get(line),
        Option.exists(({ isOpen }) => isOpen)
      )
    ),
    refuse: ({ outcome }: OpenRequest) => Deferred.fail(outcome, refusal),
    refuseLine: onLine((news) => Queue.fail(news, refusal)),
    send: (read: number) =>
      onLine((news) =>
        Queue.offer(news, ProjectChanged.make({ version: `${read}` }))
      ),
  };
});
