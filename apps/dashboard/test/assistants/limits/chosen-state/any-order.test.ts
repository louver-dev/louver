import { expect, layer } from "@effect/vitest";
import type { ProjectId } from "@louver/contracts/id";
import * as Arbitrary from "effect/Arbitrary";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HashMap from "effect/HashMap";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import type * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { firstProjects } from "#dashboard/projects/queries/projects/find-projects.ts";
import {
  atStart,
  hiddenNote,
  inDialog,
  named,
  save,
} from "#test/assistants/limits-choice.ts";
import { comeBack, openApp } from "#test/setup/browser.ts";
import { arcadeOf, jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerMood, lost, textOf } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const arcade = arcadeOf(1);
const { id } = arcade;
const third = arcadeOf(3).id;

const join = (projectId: ProjectId) =>
  asSomebodyElse((louver) =>
    louver["members.set"]({ projectId, role: "editor", userId: jonas.id })
  );

const leave = (projectId: ProjectId) =>
  asSomebodyElse((louver) =>
    louver["members.remove"]({ projectId, userId: jonas.id })
  );

const Step = Schema.Literals([
  "answers later or at once",
  "chooses Arcade 1 or not",
  "chooses Arcade 2 or not",
  "comes back to the tab",
  "gets or loses Arcade 1",
  "gets or loses Arcade 3",
  "opens the form again",
  "opens the form ten minutes later",
  "waits ten seconds",
]);

const ListRequest = Schema.fromJsonString(
  Schema.Struct({
    payload: Schema.Struct({
      first: Schema.Array(Schema.String).pipe(
        Schema.withDecodingDefaultKey(Effect.succeed([]))
      ),
      query: Schema.Literal(""),
      rows: Schema.Finite,
    }),
  })
);

const SaveRequest = Schema.fromJsonString(
  Schema.Struct({
    payload: Schema.Struct({
      limits: Schema.Struct({ projects: Schema.Array(Schema.String) }),
    }),
  })
);

const questionIn = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(
    textOf,
    Schema.decodeOption(ListRequest),
    Option.filter(
      ({ payload: { first, rows } }) =>
        rows === (first.length === 0 ? firstProjects.rows : first.length)
    ),
    Option.map(({ payload: { first } }) => Arr.join(first, " "))
  );

const savedIn = (request: HttpClientRequest.HttpClientRequest) =>
  request.pipe(
    textOf,
    Schema.decodeOption(SaveRequest),
    Option.map(({ payload: { limits } }) => limits.projects)
  );

const atFirst = { hasThird: true, isMember: true };

const openStory = Effect.fnUntraced(function* (
  sendings: Ref.Ref<readonly { readonly hasNote: boolean }[]>
) {
  const mood = yield* ServerMood;
  const now = yield* Ref.make(atFirst);
  const saved = yield* Ref.make(Option.none<readonly string[]>());
  const asked = yield* Ref.make(HashMap.empty<string, typeof atFirst>());
  const first = yield* Ref.make(atFirst);

  const watch = Effect.fnUntraced(function* <E, R>(
    response: Effect.Effect<HttpClientResponse.HttpClientResponse, E, R>,
    request: HttpClientRequest.HttpClientRequest
  ) {
    if (request.pipe(textOf, Str.includes('"accessTokens.limit"'))) {
      yield* Ref.set(saved, savedIn(request));

      return yield* lost(request);
    }

    const question = questionIn(request);

    if (Option.isNone(question)) {
      return yield* response;
    }

    const seen = yield* Ref.get(now);

    yield* Ref.update(asked, HashMap.remove(question.value));

    const answer = yield* response;

    yield* question.value === ""
      ? Ref.set(first, seen)
      : Ref.update(asked, HashMap.set(question.value, seen));

    return answer;
  });

  yield* Ref.set(mood, "well");

  yield* join(id);

  yield* join(third);

  const app = yield* openApp.pipe(
    Effect.updateService(HttpClient.HttpClient, HttpClient.transform(watch))
  );

  const tick = (name: string) =>
    Effect.suspend(() =>
      Option.fromUndefinedOr(app.root.query(named(name))).pipe(
        Option.map((check) =>
          app.change(named(name), {
            checked: HtmlLocator.checked(check) !== true,
          })
        ),
        Option.getOrElse(() => Effect.void)
      )
    );

  const close = app.click(inDialog(button("Cancel")));
  const open = app.click(button(/^Change what Release script/u));

  const steps = {
    "answers later or at once": Ref.update(mood, (is) =>
      is === "well" ? "lagging" : "well"
    ),
    "chooses Arcade 1 or not": tick("Arcade 1"),
    "chooses Arcade 2 or not": tick("Arcade 2"),
    "comes back to the tab": comeBack,
    "gets or loses Arcade 1": Effect.gen(function* () {
      const { isMember } = yield* Ref.updateAndGet(now, (before) => ({
        ...before,
        isMember: !before.isMember,
      }));

      yield* isMember ? join(id) : leave(id);
    }),
    "gets or loses Arcade 3": Effect.gen(function* () {
      const { hasThird } = yield* Ref.updateAndGet(now, (before) => ({
        ...before,
        hasThird: !before.hasThird,
      }));

      yield* hasThird ? join(third) : leave(third);
    }),
    "opens the form again": Effect.andThen(close, open),
    "opens the form ten minutes later": close.pipe(
      Effect.andThen(TestClock.adjust("10 minutes")),
      Effect.andThen(open)
    ),
    "waits ten seconds": TestClock.adjust("10 seconds"),
  };

  const isWrong = Effect.gen(function* () {
    const hasNote = app.root.query(hiddenNote) !== undefined;
    const list = yield* Ref.get(first);
    const checks = yield* Ref.get(asked);

    yield* Ref.set(saved, Option.none());

    yield* app.click(save);

    yield* TestHost.settle;

    const projects = yield* Ref.get(saved);

    if (Option.isNone(projects)) {
      return false;
    }

    yield* Ref.update(sendings, Arr.append({ hasNote }));

    const isLong = list.hasThird || list.isMember;

    const answer = isLong
      ? HashMap.get(checks, Arr.join(projects.value, " "))
      : Option.some(list);

    const isHidden = Option.map(
      answer,
      ({ isMember }) => !isMember && Arr.contains(projects.value, id)
    );

    return !Option.contains(isHidden, hasNote);
  });

  yield* open;

  return Effect.fnUntraced(function* (step: typeof Step.Type) {
    yield* steps[step];

    yield* TestHost.settle;

    yield* TestClock.adjust("1 second");

    return yield* isWrong;
  });
});

const orders = Schema.Array(Step)
  .check(Schema.isMinLength(20), Schema.isMaxLength(20))
  .pipe(Arbitrary.schema);

layer(atStart(11, { chosen: [kiosk, arcade] }), { buildPerTest: true })(
  "the form for limits",
  (it) => {
    it.effect(
      "is sent only after the last answer, and with a note about a project that it did not have",
      () =>
        Effect.gen(function* () {
          const sendings = yield* Ref.make<
            readonly { readonly hasNote: boolean }[]
          >([]);

          const isRight = Effect.fnUntraced(function* (
            steps: readonly (typeof Step.Type)[]
          ) {
            const take = yield* openStory(sendings);

            const faults = yield* Effect.forEach(steps, take, {
              concurrency: 1,
            });

            return !Arr.some(faults, (is) => is);
          }, Effect.scoped);

          const result = yield* Arbitrary.checkEffect(orders, isRight, {
            runs: 50,
          });

          expect(Arbitrary.formatCheckFailure(result)).toBeUndefined();

          const sent = yield* Ref.get(sendings);

          expect(
            Arr.dedupeWith(sent, (one, other) => one.hasNote === other.hasNote)
          ).toHaveLength(2);
        }),
      60_000
    );
  }
);
