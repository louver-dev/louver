import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { dataOf } from "#effect/louver/server-sent-events.ts";

const Event = Schema.Union([
  Schema.Struct({ data: Schema.Int }),
  Schema.Struct({ other: Schema.Literals([": keepalive", "retry: 3000"]) }),
]);

const Sent = Schema.Struct({
  events: Schema.Array(Event),
  size: Schema.Int.check(Schema.isBetween({ maximum: 60, minimum: 1 })),
});

const inParts = (text: string, size: number) =>
  Arr.map(Arr.chunksOf(text, size), (letters) => Arr.join(letters, ""));

describe("server-sent events", () => {
  it.effect.prop(
    "arrive once and in order, wherever the text is cut",
    { sent: Sent },
    ({ sent: { events, size } }) =>
      Effect.gen(function* () {
        const text = Arr.join(
          Arr.map(events, (event) =>
            "data" in event ? `data: ${event.data}\n\n` : `${event.other}\n\n`
          ),
          ""
        );

        const received = yield* Stream.fromIterable(inParts(text, size)).pipe(
          dataOf,
          Stream.runCollect
        );

        assert.deepStrictEqual(
          received,
          Arr.flatMap(events, (event) =>
            "data" in event ? [String(event.data)] : []
          )
        );
      })
  );

  it.effect("start anew on the next connection", () =>
    Effect.gen(function* () {
      const answers = ["data: lo", "data: new\n\n"];

      const events = Stream.suspend(() =>
        Stream.fromIterable(answers.splice(0, 1))
      ).pipe(dataOf);

      const lost = yield* Stream.runCollect(events);
      const next = yield* Stream.runCollect(events);

      assert.deepStrictEqual([lost, next], [[], ["new"]]);
    })
  );
});
