import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { pageSteps } from "./page-steps.ts";
import { openPage, questions } from "./page-world.ts";
import type { View } from "./page-world.ts";
import { recordList } from "./record-list.ts";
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

/** Records what happens to the page with the flag list. */
export const pageRecorder = recordList(
  "/projects/kiosk/flags?query=alpha",
  Effect.fnUntraced(function* (server) {
    const page = yield* openPage(server);
    const steps = yield* pageSteps(page, server);

    return yield* recorderOf({ look: page.look, observe, steps });
  })
);

/** How a trace has to follow the model. */
export const likeThePage = likeModel("kept_pages", [
  "away",
  "line",
  "question",
  "requests",
  "shown",
  "version",
]);
