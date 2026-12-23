import { NodeServices } from "@effect/platform-node";
import { assert } from "@effect/vitest";
import { Effect, Schema, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

export interface TraceLine {
  readonly action?: string;
  readonly args?: readonly Schema.Json[];
  readonly state: Readonly<Record<string, Schema.Json>>;
}

const encodeLine = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

export const checkTrace = Effect.fnUntraced(
  function* ({
    actions,
    fields,
    lines,
    model,
    spec,
  }: {
    readonly actions: readonly string[];
    readonly fields: readonly string[];
    readonly lines: readonly TraceLine[];
    readonly model: string;
    readonly spec: string;
  }) {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    const trace = yield* Effect.forEach(lines, (line) => encodeLine(line), {
      concurrency: 1,
    });

    const child = yield* spawner.spawn(
      ChildProcess.make(
        "node_modules/.bin/spock",
        [
          "trace",
          `spec/${spec}.spock`,
          "-",
          `--model=${model}`,
          `--require-actions=${actions.join(",")}`,
          `--require-fields=${fields.join(",")}`,
          "--max-stutters=0",
        ],
        { stdin: Stream.make(trace.join("\n")).pipe(Stream.encodeText) }
      )
    );

    const output = yield* child.all.pipe(Stream.decodeText(), Stream.mkString);

    assert.strictEqual(yield* child.exitCode, 0, output);
  },
  Effect.scoped,
  Effect.provide(NodeServices.layer)
);
