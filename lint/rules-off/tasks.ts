import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { runJson } from "./run.ts";

const Graph = Schema.Struct({
  tasks: Schema.Record(
    Schema.String,
    Schema.Struct({
      command: Schema.Union([Schema.String, Schema.Array(Schema.String)]),
    })
  ),
});

export const readTasks = Effect.gen(function* () {
  const { tasks } = yield* runJson(Graph, "vp run --json");
  const { ready } = tasks;
  const steps = new Set([ready?.command ?? []].flat());

  const commands = [...steps].flatMap(
    (step) => tasks[step.replace("vp run ", "")]?.command ?? step
  );

  const notInReady = Object.keys(tasks).filter(
    (name) => name !== "ready" && !steps.has(`vp run ${name}`)
  );

  return { commands, notInReady };
});
