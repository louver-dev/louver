import { assert, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { withLogger } from "evlog/effect";
import { vi } from "vite-plus/test";

import { logLayer } from "#worker/log.ts";

const decodeLine = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      error: Schema.Struct({
        causes: Schema.Array(Schema.Struct({ message: Schema.String })),
        code: Schema.optionalKey(Schema.String),
        message: Schema.String,
      }),
    })
  )
);

const driver = new Error("busy, password=1234 by ada@example.com");
const waiting = new Error("cannot wait", { cause: driver });
const failed = new Error("cannot save", { cause: waiting });

it.effect("an error has one short form, in a request and outside", () =>
  Effect.gen(function* () {
    const print = vi.spyOn(console, "error");
    const report = Effect.logError("Louver failed", Cause.fail(failed));

    yield* Effect.logError("Louver failed", failed).pipe(
      Effect.andThen(report),
      Effect.andThen(report.pipe(withLogger("save"))),
      Effect.provide(logLayer({ APP_ENV: "production" }))
    );

    const lines = yield* Effect.forEach(
      print.mock.calls,
      ([line]) => decodeLine(line),
      { concurrency: 1 }
    );

    const error = {
      causes: [
        { message: "cannot wait" },
        { message: "busy, password=[REDACTED] by a***@***.com" },
      ],
      message: "cannot save",
    };

    assert.deepStrictEqual(lines, [{ error }, { error }, { error }]);
  })
);

it.effect("keeps the code and the other errors, also without a stack", () =>
  Effect.gen(function* () {
    const print = vi.spyOn(console, "error");

    const first = Object.assign(new Error("first"), { code: "E1" });

    Reflect.deleteProperty(first, "stack");

    const both = Cause.combine(
      Cause.die(first),
      Cause.die(new Error("second"))
    );

    const report = Effect.logError("Louver failed", both);

    yield* Effect.failCause(both).pipe(
      withLogger("save"),
      Effect.exit,
      Effect.andThen(report),
      Effect.provide(logLayer({ APP_ENV: "production" }))
    );

    const lines = yield* Effect.forEach(
      print.mock.calls,
      ([line]) => decodeLine(line),
      { concurrency: 1 }
    );

    const error = {
      causes: [{ message: "second" }],
      code: "E1",
      message: "first",
    };

    assert.deepStrictEqual(lines, [{ error }, { error }]);
  })
);
