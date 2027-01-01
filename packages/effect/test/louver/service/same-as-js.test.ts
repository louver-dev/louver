import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { createMemory, startServer } from "#test/setup/app.ts";
import { Call, runCall } from "#test/setup/calls.ts";
import { createJsApp } from "#test/setup/js-app.ts";

const first: readonly (typeof Call.Type)[] = [
  { options: {}, role: "editor", what: "createSegment" },
  { options: {}, role: "editor", what: "turnOn" },
  { options: {}, role: "editor", what: "addRule" },
  { options: {}, role: "editor", what: "turnOn" },
];

interface TaggedError {
  readonly _tag: string;
  readonly message: string;
}

const Calls = Schema.Array(Call).check(Schema.isMaxLength(12));

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const withoutRandom = Fn.flow(
  Str.replaceAll(/[\da-f]{8}-[\da-f-]{27}/gu, "id"),
  Str.replaceAll(/"(?:at|createdAt|hash|lastCharacters)":"[^"]*"/gu, "time"),
  Str.replaceAll(/"(?:<redacted>|louver_client_[\w-]{43})"/gu, "secret")
);

describe("the same calls", () => {
  it.effect.prop(
    "have the same results, errors, changes and saved flags as with `@louver/js`",
    { calls: Calls },
    ({ calls: others }) =>
      Effect.gen(function* () {
        const calls = [...first, ...others];
        const { changes, database } = createMemory();
        const { as } = yield* startServer(database);
        const memoryOfJs = createMemory();
        const js = createJsApp(memoryOfJs);

        const outcomes = yield* Effect.forEach(
          calls,
          (call) =>
            runCall<Effect.Effect<unknown, TaggedError>>(
              as({ id: "17", role: call.role }),
              call
            ).pipe(
              Effect.mapError(({ _tag, message }) => ({
                message,
                name: `${_tag}Error`,
              })),
              Effect.exit
            ),
          { concurrency: 1 }
        );

        const outcomesOfJs = yield* Effect.forEach(calls, js.call, {
          concurrency: 1,
        });

        const saved = yield* database.load;
        const all = yield* toJson({ changes, outcomes, saved });

        const allOfJs = yield* toJson({
          changes: memoryOfJs.changes,
          outcomes: outcomesOfJs,
          saved: yield* memoryOfJs.database.load,
        });

        assert.strictEqual(withoutRandom(all), withoutRandom(allOfJs));
      }),
    { arbitrary: { runs: 300 } }
  );
});
