import {
  ProjectByKeySchema,
  ProjectsPageSchema,
} from "@louver/contracts/list/projects/answer";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { arcadeOf, kiosk } from "#test/setup/kiosk.ts";
import { answered, lost, textOf } from "#test/setup/louver/server-mood.ts";
import { firstProjects } from "#test/trace/record-list.ts";

type Part = "CannotSay" | "Has" | "Lacks";

interface Question<A> {
  readonly outcome: Deferred.Deferred<Option.Option<A>>;
  readonly reading: Option.Option<A>;
}

const pageAsJson = Schema.encodeEffect(
  Schema.fromJsonString(ProjectsPageSchema)
);

const singleAsJson = Schema.encodeEffect(
  Schema.fromJsonString(ProjectByKeySchema)
);

const rowsIn = {
  CannotSay: Arr.makeBy(10, (at) => arcadeOf(at + 1)),
  Has: firstProjects,
  Lacks: [arcadeOf(1)],
};

const pageWith = (part: Part) => {
  const rows = rowsIn[part];
  const total = part === "CannotSay" ? rows.length + 1 : rows.length;

  return pageAsJson(
    ProjectsPageSchema.make({ count: total, digest: part, rows, total })
  );
};

const singleWith = (isListed: boolean) =>
  singleAsJson({ project: isListed ? Option.some(kiosk) : Option.none() });

const handQuestion = Effect.fnUntraced(function* <A, E>(
  parts: readonly string[],
  toJson: (answer: A) => Effect.Effect<string, E>
) {
  const question = yield* Ref.make(Option.none<Question<A>>());

  const ask = Effect.fnUntraced(function* (
    request: HttpClientRequest.HttpClientRequest
  ) {
    const outcome = yield* Deferred.make<Option.Option<A>>();

    yield* Ref.set(
      question,
      Option.some({ outcome, reading: Option.none<A>() })
    );

    const answer = yield* Deferred.await(outcome).pipe(
      Effect.ensuring(
        Ref.update(
          question,
          Option.filter((current) => current.outcome !== outcome)
        )
      )
    );

    return yield* Option.match(answer, {
      onNone: () => lost(request),
      onSome: (value) =>
        toJson(value).pipe(
          Effect.map((json) =>
            answered(request, `{"_tag":"Success","value":${json}}`)
          ),
          Effect.orDie
        ),
    });
  });

  return {
    ask,
    question,
    answer: Ref.get(question).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.flatMap(({ outcome, reading }) =>
        Deferred.succeed(outcome, reading)
      ),
      Effect.orDie
    ),
    isFor: (request: HttpClientRequest.HttpClientRequest) =>
      Arr.every(parts, (part) => request.pipe(textOf, Str.includes(part))),
    lose: Ref.get(question).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.void,
          onSome: ({ outcome }) => Deferred.succeed(outcome, Option.none()),
        })
      )
    ),
    read: (answer: A) =>
      Ref.update(
        question,
        Option.map((known) => ({ ...known, reading: Option.some(answer) }))
      ),
  };
});

const isDeletion = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(textOf, Str.includes('"projects.delete"'));

/**
 * Holds back the two questions of the browser about the projects: the one for the `first` projects, and
 * the one for Kiosk by its `key`. Call `hold` once the page is open. Then `read` says what the server
 * finds, and `answer` or `lose` ends the question. Call `release` at the end, because a page that waits
 * for an answer does not close. A deletion gets a yes, but the project stays, so that
 * the person can have it again later.
 */
export const handProjects = Effect.gen(function* () {
  const first = yield* handQuestion(['"projects.page"', '"rows":10'], pageWith);

  const key = yield* handQuestion(
    ['"projects.byKey"', `"${kiosk.key}"`],
    singleWith
  );

  const isHeld = yield* Ref.make(false);

  const client = HttpClient.HttpClient.pipe(
    Effect.map(
      HttpClient.transform((response, request) =>
        isHeld.pipe(
          Ref.get,
          Effect.flatMap((isOn) =>
            Arr.findFirst(
              [first, key],
              ({ isFor }) => isOn && isFor(request)
            ).pipe(
              Option.match({
                onNone: () =>
                  isDeletion(request)
                    ? Effect.succeed(
                        answered(request, '{"_tag":"Success","value":null}')
                      )
                    : response,
                onSome: ({ ask }) => ask(request),
              })
            )
          )
        )
      )
    ),
    Layer.effect(HttpClient.HttpClient)
  );

  return {
    client,
    first,
    key,
    hold: Ref.set(isHeld, true),
    release: Ref.set(isHeld, false).pipe(
      Effect.andThen(first.lose),
      Effect.andThen(key.lose)
    ),
  };
});
