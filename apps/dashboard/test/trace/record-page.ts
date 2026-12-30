import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Random from "effect/Random";

import { browserAt } from "#test/setup/browser.ts";

import { handServer } from "./hand-server.ts";
import { pageSteps } from "./page-steps.ts";
import { openPage, questions } from "./page-world.ts";
import type { View } from "./page-world.ts";
import { likeModel, recorderOf } from "./record-world.ts";

const observe = (view: View) => ({
  away: view.away,
  line: {
    connected: view.connected,
    newest: Option.getOrNull(view.newest),
  },
  question: view.question,
  requests: Arr.map(questions, (question) => [
    question,
    Arr.findLast(view.requests, ({ name }) => name === question).pipe(
      Option.match({ onNone: () => "Idle", onSome: ({ reading }) => reading })
    ),
  ]),
  shown: Option.getOrNull(view.shown),
  version: view.version,
});

const openRecorder = Effect.fnUntraced(function* (
  server: Effect.Success<typeof handServer>
) {
  const page = yield* openPage(server);
  const steps = yield* pageSteps(page, server);

  return yield* recorderOf({ look: page.look, observe, steps });
});

const record = <A, E, R>(
  steps: readonly unknown[],
  run: (
    recorder: Effect.Success<ReturnType<typeof openRecorder>>
  ) => Effect.Effect<A, E, R>
) =>
  handServer.pipe(
    Effect.flatMap((server) =>
      openRecorder(server).pipe(
        Effect.flatMap(run),
        Effect.provide(
          server.client.pipe(
            Layer.provideMerge(
              browserAt("/projects/kiosk/flags?query=alpha", {
                answers: server.answers,
                isSignedIn: true,
              })
            )
          )
        )
      )
    ),
    Effect.scoped,
    Random.withSeed(Arr.join(Arr.map(steps, String), " "))
  );

/** Runs these steps on the page with the flag list, in this order. */
export const recordPage = (...steps: readonly string[]) =>
  record(steps, ({ recordSteps }) => recordSteps(steps));

/** Runs a step on the page with the flag list for each of the `picks`, which picks from the steps that are possible then. The same picks always give the same recording. */
export const recordAnyPage = (picks: readonly number[]) =>
  record(picks, ({ recordAny }) => recordAny(picks));

/** How a trace has to follow the model. */
export const likeThePage = likeModel("kept_pages", [
  "away",
  "line",
  "question",
  "requests",
  "shown",
  "version",
]);
