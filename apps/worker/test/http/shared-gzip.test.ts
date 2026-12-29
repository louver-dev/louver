import { promisify } from "node:util";
import { constants, gunzip } from "node:zlib";

import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { sharedGzip } from "../../src/http/shared-gzip.ts";

const compress = (chunks: readonly Uint8Array[]) =>
  Stream.fromIterable(chunks).pipe(sharedGzip, Stream.runCollect);

const join = (chunks: readonly Uint8Array[]) =>
  Uint8Array.from(Arr.flatMap(chunks, (chunk) => [...chunk]));

const read = (sent: readonly Uint8Array[], finishFlush = constants.Z_FINISH) =>
  Effect.promise(() => promisify(gunzip)(join(sent), { finishFlush })).pipe(
    Effect.map((bytes) => Uint8Array.from(bytes))
  );

describe("the shared gzip", () => {
  it.effect.prop(
    "is a complete file, and each chunk is readable at once",
    { chunks: Schema.Array(Schema.Uint8Array) },
    ({ chunks }) =>
      Effect.gen(function* () {
        const [header = new Uint8Array(), ...sent] = yield* compress(chunks);
        const whole = yield* read([header, ...sent]);

        const readAfterEach = yield* Effect.forEach(
          chunks,
          (_, at) =>
            read([header, ...Arr.take(sent, at + 1)], constants.Z_SYNC_FLUSH),
          { concurrency: "unbounded" }
        );

        assert.deepStrictEqual(whole, join(chunks));

        assert.deepStrictEqual(
          readAfterEach,
          Arr.map(chunks, (_, at) => join(Arr.take(chunks, at + 1)))
        );
      })
  );

  it.effect("compresses a chunk once for all streams that send it", () =>
    Effect.gen(function* () {
      const shared = Uint8Array.of(1);

      const [[, ofOne], [, ofAnother]] = yield* Effect.all(
        [compress([shared]), compress([shared, Uint8Array.of(0)])],
        { concurrency: "unbounded" }
      );

      assert.isDefined(ofOne);

      assert.strictEqual(ofOne, ofAnother);
    })
  );
});
